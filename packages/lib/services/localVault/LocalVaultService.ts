import * as chokidar from 'chokidar';
import { Mutex } from 'async-mutex';
import * as path from 'path';
import * as fs from 'fs-extra';

import Setting from '../../models/Setting';
import Note from '../../models/Note';
import Folder from '../../models/Folder';
import Resource from '../../models/Resource';
import Tag from '../../models/Tag';
import BaseModel, { ModelType } from '../../BaseModel';
import ItemChange from '../../models/ItemChange';
import { NoteEntity, ResourceEntity } from '../database/types';
import eventManager, { EventName, LocalVaultItemChangeEvent } from '../../eventManager';
import shim from '../../shim';
import { Stat } from '../../fs-driver-base';
import { basename, fileExtension, filename, friendlySafeFilename, rtrimSlashes, safeFileExtension, toForwardSlashes } from '../../path-utils';
import { parse, noteToFrontMatter } from '../../utils/frontMatter';
import markdownUtils from '../../markdownUtils';
import htmlUtils from '../../htmlUtils';
import { isDataUrl } from '@joplin/utils/url';
import resolvePathWithinDir from '../../utils/resolvePathWithinDir';
import { MarkupToHtml } from '@joplin/renderer';
import getTrashFolderId from '../trash/getTrashFolderId';
import Logger from '@joplin/utils/Logger';
import { _ } from '../../locale';
import { stripBom } from '../../string-utils';

const md5 = require('md5');
const { pregQuote } = require('../../string-utils-common');

const logger = Logger.create('LocalVaultService');

const NOTE_EXTENSIONS = ['md', 'markdown', 'html'];
const RESOURCES_DIR = '_resources';
const META_DIR = '.joplin';
const INDEX_FILENAME = 'index.json';

interface VaultIndexNote {
	path: string;
	title: string;
	fileHash: string|null;
	dbUpdatedTime: number;
	fileMtimeMs: number;
	fileSize: number;
}

interface VaultIndexFolder {
	path: string;
	title: string;
}

interface VaultIndexResource {
	path: string;
	title: string;
	mime: string;
	fileExtension: string;
	fileHash: string|null;
	fileMtimeMs: number;
	fileSize: number;
}

interface VaultIndexData {
	version: number;
	notes: Record<string, VaultIndexNote>;
	folders: Record<string, VaultIndexFolder>;
	resources: Record<string, VaultIndexResource>;
}

interface VaultNoteFileInfo {
	relPath: string;
	absPath: string;
	stat: Stat;
	id: string|null;
	contentHash: string|null;
	parsed: { metadata: NoteEntity; tags: string[] }|null;
}

interface ImportContext {
	pathToNoteId: Map<string, string>;
	pathToResourceId: Map<string, string>;
	inProgress: Set<string>;
}

const emptyIndex = (): VaultIndexData => ({
	version: 1,
	notes: {},
	folders: {},
	resources: {},
});

const dirOf = (relPath: string) => {
	const index = relPath.lastIndexOf('/');
	return index >= 0 ? relPath.substring(0, index) : '';
};

const extOf = (relPath: string) => fileExtension(relPath).toLowerCase();

const isNoteExtension = (ext: string) => NOTE_EXTENSIONS.includes(ext.toLowerCase());

const isItemId = (id: string) => /^[0-9a-zA-Z]{32}$/.test(id);

export default class LocalVaultService {
	private static instance_: LocalVaultService;

	public static instance() {
		if (!this.instance_) this.instance_ = new LocalVaultService();
		return this.instance_;
	}

	private vaultPath_ = '';
	private hasVaultLock_ = false;
	private index_: VaultIndexData = emptyIndex();
	private active_ = false;
	private initialized_ = false;
	private watchEnabled_ = true;
	private mutex_ = new Mutex();
	// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Chokidar typings vary across versions; only watch, on and close are used
	private watcher_: any = null;
	private watcherTimer_: ReturnType<typeof setTimeout>|null = null;
	private watcherEvents_: { event: string; relPath: string }[] = [];
	private reflowTimer_: ReturnType<typeof setTimeout>|null = null;
	private suppressed_: Set<string> = new Set();
	private suppressAllModelEvents_ = false;
	private suppressTagEvents_ = false;
	private foldersWithMissingDir_: Set<string> = new Set();
	private pathMapChanged_ = false;
	private recentlyWrittenPaths_: Map<string, { mtimeMs: number; size: number; time: number }> = new Map();
	private recentlyRemovedPaths_: Map<string, number> = new Map();

	private onLocalVaultItemChange_ = (event: LocalVaultItemChangeEvent) => {
		if (!this.active_ || this.suppressAllModelEvents_) return;
		const key = this.itemKey_(event.itemType, event.itemId);
		if (this.suppressed_.has(key)) return;

		if (event.itemType === ModelType.Note) {
			this.scheduleOperation_(async () => {
				await this.syncNoteFromDb_(event.itemId);
				await this.afterVaultOperation_();
			});
		} else if (event.itemType === ModelType.Folder) {
			this.scheduleOperation_(async () => {
				if (event.eventType === 'delete') {
					await this.removeFolderFromVault_(event.itemId);
				} else {
					await this.syncFolderFromDb_(event.itemId);
				}
				await this.afterVaultOperation_();
			});
		} else if (event.itemType === ModelType.Resource) {
			this.scheduleOperation_(async () => {
				if (event.eventType === 'delete') {
					await this.removeResourceFromVault_(event.itemId);
				} else {
					await this.syncResourceFromDb_(event.itemId);
				}
				await this.afterVaultOperation_();
			});
		} else if (event.itemType === ModelType.Tag || event.itemType === ModelType.NoteTag) {
			if (!this.suppressTagEvents_) this.scheduleReflow_();
		}
	};

	private onItemChange_ = (event: { itemType: ModelType; itemId: string }) => {
		if (!this.active_ || this.suppressAllModelEvents_) return;
		if (event.itemType !== ModelType.Note) return;
		if (this.suppressed_.has(this.itemKey_(ModelType.Note, event.itemId))) return;
		this.scheduleOperation_(async () => {
			await this.syncNoteFromDb_(event.itemId);
			await this.afterVaultOperation_();
		});
	};

	private onSettingsChange_ = (event: { keys: string[] }) => {
		if (event.keys.includes('localVault.path')) {
			void this.reload();
		}
	};

	public async initialize(options: { watch?: boolean } = {}) {
		if (this.initialized_) {
			await this.reload();
			return;
		}
		this.initialized_ = true;
		if ('watch' in options) this.watchEnabled_ = options.watch;
		eventManager.on(EventName.LocalVaultItemChange, this.onLocalVaultItemChange_);
		eventManager.on(EventName.ItemChange, this.onItemChange_);
		eventManager.on(EventName.SettingsChange, this.onSettingsChange_);
		await this.reload();
	}

	public async shutdown() {
		this.active_ = false;
		eventManager.off(EventName.LocalVaultItemChange, this.onLocalVaultItemChange_);
		eventManager.off(EventName.ItemChange, this.onItemChange_);
		eventManager.off(EventName.SettingsChange, this.onSettingsChange_);
		await this.mutex_.runExclusive(async () => {
			this.initialized_ = false;
			await this.stopWatcher_();
			await this.releaseVaultLock_();
			this.vaultPath_ = '';
			this.index_ = emptyIndex();
			if (this.reflowTimer_) {
				clearTimeout(this.reflowTimer_);
				this.reflowTimer_ = null;
			}
		});
	}

	public async reload() {
		const desiredPathRaw = (Setting.value('localVault.path') || '').toString().trim();
		const desiredPath = desiredPathRaw ? toForwardSlashes(shim.fsDriver().resolve(desiredPathRaw)) : '';

		await this.mutex_.runExclusive(async () => {
			if (this.active_ && this.vaultPath_ === desiredPath) return;
			if (!desiredPath && !this.active_) return;

			this.active_ = false;
			await this.stopWatcher_();
			await this.releaseVaultLock_();
			this.foldersWithMissingDir_.clear();
			this.pathMapChanged_ = false;

			if (!desiredPath) {
				this.vaultPath_ = '';
				this.index_ = emptyIndex();
				return;
			}

			this.vaultPath_ = rtrimSlashes(desiredPath);
			await this.ensureVaultDirs_();
			if (!await this.acquireVaultLock_()) {
				this.vaultPath_ = '';
				this.index_ = emptyIndex();
				return;
			}
			await this.loadIndex_();
			await this.reconcileAll_(true);
			this.active_ = true;
			if (this.watchEnabled_) await this.startWatcher_();
		});
	}

	public async reconcile() {
		await this.mutex_.runExclusive(async () => {
			if (!this.active_) return;
			await this.reconcileAll_(false);
		});
	}

	private itemKey_(itemType: ModelType, itemId: string) {
		return `${itemType}:${itemId}`;
	}

	private scheduleOperation_(fn: ()=> Promise<void>) {
		void this.mutex_.runExclusive(async () => {
			if (!this.active_) return;
			try {
				await fn();
			} catch (error) {
				logger.error('Error while synchronising local vault:', error);
			}
		});
	}

	private scheduleReflow_() {
		if (this.reflowTimer_) return;
		this.reflowTimer_ = setTimeout(() => {
			this.reflowTimer_ = null;
			this.scheduleOperation_(async () => {
				await this.rewriteAllNoteFiles_();
				await this.saveIndex_();
			});
		}, 300);
	}

	private async afterVaultOperation_() {
		if (this.pathMapChanged_) {
			this.scheduleReflow_();
		}
		this.pruneRecentPaths_();
		await this.saveIndex_();
	}

	private pruneRecentPaths_() {
		const cutoff = Date.now() - 60 * 1000;
		if (this.recentlyWrittenPaths_.size > 200) {
			for (const [relPath, entry] of this.recentlyWrittenPaths_) {
				if (entry.time < cutoff) this.recentlyWrittenPaths_.delete(relPath);
			}
		}
		if (this.recentlyRemovedPaths_.size > 200) {
			for (const [relPath, time] of this.recentlyRemovedPaths_) {
				if (time < cutoff) this.recentlyRemovedPaths_.delete(relPath);
			}
		}
	}

	private async ensureVaultDirs_() {
		await shim.fsDriver().mkdir(this.vaultPath_);
		await shim.fsDriver().mkdir(`${this.vaultPath_}/${RESOURCES_DIR}`);
		await shim.fsDriver().mkdir(`${this.vaultPath_}/${META_DIR}`);
	}

	private indexPath_() {
		return `${this.vaultPath_}/${META_DIR}/${INDEX_FILENAME}`;
	}

	private vaultLockPath_() {
		return this.vaultPath_ ? `${this.vaultPath_}/${META_DIR}/vault.lock` : '';
	}

	private isProcessAlive_(pid: number) {
		if (!pid) return false;
		try {
			process.kill(pid, 0);
			return true;
		} catch (error) {
			return error.code === 'EPERM';
		}
	}

	private async acquireVaultLock_() {
		const lockPath = this.vaultLockPath_();
		const writeLock = async () => {
			try {
				await fs.writeFile(lockPath, JSON.stringify({ pid: process.pid }), { flag: 'wx' });
				return true;
			} catch (error) {
				if (error.code === 'EEXIST') return false;
				throw error;
			}
		};

		if (await writeLock()) {
			this.hasVaultLock_ = true;
			return true;
		}

		let ownerPid = 0;
		try {
			ownerPid = JSON.parse(await fs.readFile(lockPath, 'utf8')).pid;
		} catch (error) {
			ownerPid = 0;
		}

		if (this.isProcessAlive_(ownerPid)) {
			logger.warn(`Local vault is already open in another Dewquill window (PID ${ownerPid}): ${this.vaultPath_}`);
			return false;
		}

		await fs.remove(lockPath);
		if (await writeLock()) {
			this.hasVaultLock_ = true;
			return true;
		}

		return false;
	}

	private async releaseVaultLock_() {
		if (!this.hasVaultLock_ || !this.vaultPath_) return;
		const lockPath = this.vaultLockPath_();
		try {
			const lock = JSON.parse(await fs.readFile(lockPath, 'utf8'));
			if (lock.pid === process.pid) await fs.remove(lockPath);
		} catch (error) {
			if (error.code !== 'ENOENT') logger.warn('Could not release local vault lock:', error);
		}
		this.hasVaultLock_ = false;
	}

	private async loadIndex_() {
		const indexPath = this.indexPath_();
		this.index_ = emptyIndex();
		if (!(await shim.fsDriver().exists(indexPath))) return;
		try {
			const parsed = JSON.parse(await shim.fsDriver().readFile(indexPath, 'utf8'));
			this.index_ = {
				version: 1,
				notes: parsed.notes || {},
				folders: parsed.folders || {},
				resources: parsed.resources || {},
			};
		} catch (error) {
			logger.warn('Could not parse local vault index, starting with an empty index:', error);
			this.index_ = emptyIndex();
		}
	}

	private async saveIndex_() {
		if (!this.vaultPath_) return;
		const indexPath = this.indexPath_();
		const tempPath = `${indexPath}.${BaseModel.generateUuid()}.tmp`;
		await shim.fsDriver().writeFile(tempPath, JSON.stringify(this.index_, null, '\t'), 'utf8');
		await shim.fsDriver().move(tempPath, indexPath);
	}

	private absPath_(relPath: string) {
		return relPath ? `${this.vaultPath_}/${relPath}` : this.vaultPath_;
	}

	private relPathFromAbs_(absPath: string): string|null {
		const vault = toForwardSlashes(this.vaultPath_);
		const target = toForwardSlashes(absPath);
		if (target === vault) return '';
		if (!target.startsWith(`${vault}/`)) return null;
		return target.substring(vault.length + 1);
	}

	private isHiddenRelPath_(relPath: string) {
		return relPath.split('/').some(p => p.startsWith('.'));
	}

	private isVaultNotePath_(relPath: string) {
		if (!relPath) return false;
		if (this.isHiddenRelPath_(relPath)) return false;
		const parts = relPath.split('/');
		if (parts[0] === RESOURCES_DIR || parts[0] === META_DIR) return false;
		return isNoteExtension(extOf(relPath));
	}

	private isSpecialFolder_(folder: { id?: string }) {
		return folder.id === getTrashFolderId() || folder.id === Folder.conflictFolderId();
	}

	private async getDbFolders_() {
		const folders = await Folder.all({ includeDeleted: false });
		return folders.filter(folder => folder.deleted_time === 0 && !this.isSpecialFolder_(folder));
	}

	private folderIdByPath_(folderPath: string): string|null {
		for (const [id, entry] of Object.entries(this.index_.folders)) {
			if (entry.path === folderPath) return id;
		}
		return null;
	}

	private noteEntryByPath_(relPath: string): [string, VaultIndexNote]|null {
		for (const [id, entry] of Object.entries(this.index_.notes)) {
			if (entry.path === relPath) return [id, entry];
		}
		return null;
	}

	private reservedPaths_(exclude: { noteId?: string; folderId?: string } = {}) {
		const output = new Set<string>();
		for (const [id, entry] of Object.entries(this.index_.folders)) {
			if (id !== exclude.folderId && entry.path) output.add(entry.path.toLowerCase());
		}
		for (const [id, entry] of Object.entries(this.index_.notes)) {
			if (id !== exclude.noteId) output.add(entry.path.toLowerCase());
		}
		for (const entry of Object.values(this.index_.resources)) {
			output.add(entry.path.toLowerCase());
		}
		return output;
	}

	private async uniqueVaultPath_(desiredRelPath: string, reserved: Set<string>) {
		const ext = fileExtension(desiredRelPath);
		const base = ext ? desiredRelPath.substring(0, desiredRelPath.length - ext.length - 1) : desiredRelPath;
		const fullExt = ext ? `.${ext}` : '';
		let candidate = desiredRelPath;
		let counter = 1;
		while (true) {
			const available = !reserved.has(candidate.toLowerCase()) && !(await shim.fsDriver().exists(this.absPath_(candidate)));
			if (available) return candidate;
			candidate = `${base}-${counter}${fullExt}`;
			counter++;
		}
	}

	private async uniqueFolderPath_(desiredRelPath: string, folderId: string, allowExistingDir: boolean) {
		const reserved = this.reservedPaths_({ folderId });
		let candidate = desiredRelPath;
		let counter = 1;
		while (true) {
			let available = !reserved.has(candidate.toLowerCase());
			if (available) {
				const absPath = this.absPath_(candidate);
				if (await shim.fsDriver().exists(absPath)) {
					available = allowExistingDir && await shim.fsDriver().isDirectory(absPath);
				}
			}
			if (available) return candidate;
			candidate = `${desiredRelPath}-${counter}`;
			counter++;
		}
	}

	private async reconcileFolders_() {
		const existingFolders = await this.getDbFolders_();
		const dbFolderIds = new Set(existingFolders.map(folder => folder.id));

		const missingFolders = Object.entries(this.index_.folders)
			.filter(([id]) => !dbFolderIds.has(id))
			.sort((a, b) => a[1].path.split('/').length - b[1].path.split('/').length);

		for (const [id, entry] of missingFolders) {
			const absPath = this.absPath_(entry.path);
			const exists = entry.path === '' ? await shim.fsDriver().isDirectory(this.vaultPath_) : await shim.fsDriver().isDirectory(absPath);
			if (!exists) {
				delete this.index_.folders[id];
				continue;
			}
			const parentPath = dirOf(entry.path);
			const parentId = parentPath ? (this.folderIdByPath_(parentPath) || '') : '';
			try {
				await Folder.save({ id, title: entry.title, parent_id: parentId }, { isNew: true });
			} catch (error) {
				logger.warn(`Could not restore notebook ${id} from local vault:`, error);
			}
		}

		const dbFolders = await this.getDbFolders_();
		for (const folder of dbFolders) {
			const entry = this.index_.folders[folder.id];
			if (entry && entry.path !== '') {
				const exists = await shim.fsDriver().isDirectory(this.absPath_(entry.path));
				if (!exists) {
					this.foldersWithMissingDir_.add(folder.id);
					continue;
				}
			}
			await this.syncFolderFromDb_(folder.id);
		}
	}

	private async ensureFolderIndexForDb_(folderId: string, depth = 0): Promise<string> {
		if (!folderId || depth > 50) return '';
		if (this.index_.folders[folderId]) return this.index_.folders[folderId].path;
		const folder = await Folder.load(folderId);
		if (!folder || folder.deleted_time > 0 || this.isSpecialFolder_(folder)) return '';
		await this.syncFolderFromDb_(folderId);
		return this.index_.folders[folderId]?.path ?? '';
	}

	private async syncFolderFromDb_(folderId: string) {
		const folder = await Folder.load(folderId);
		if (!folder || folder.deleted_time > 0 || this.isSpecialFolder_(folder)) {
			await this.removeFolderFromVault_(folderId);
			return;
		}

		const entry = this.index_.folders[folderId];
		if (!entry) {
			const parentPath = folder.parent_id ? await this.ensureFolderIndexForDb_(folder.parent_id) : '';
			const base = friendlySafeFilename(folder.title, null);
			const desired = parentPath ? `${parentPath}/${base}` : base;
			const folderPath = await this.uniqueFolderPath_(desired, folderId, true);
			this.index_.folders[folderId] = { path: folderPath, title: folder.title };
			if (folderPath) await shim.fsDriver().mkdir(this.absPath_(folderPath));
			return;
		}

		if (entry.path === '') {
			entry.title = folder.title;
			return;
		}

		const parentPath = folder.parent_id ? await this.ensureFolderIndexForDb_(folder.parent_id) : '';
		const currentParent = dirOf(entry.path);
		if (entry.title !== folder.title || currentParent !== parentPath) {
			const base = friendlySafeFilename(folder.title, null);
			const desired = parentPath ? `${parentPath}/${base}` : base;
			const oldPath = entry.path;
			const newPath = desired === oldPath ? oldPath : await this.uniqueFolderPath_(desired, folderId, false);
			if (newPath !== oldPath) {
				const oldAbs = this.absPath_(oldPath);
				const newAbs = this.absPath_(newPath);
				if (await shim.fsDriver().isDirectory(oldAbs)) {
					const newParent = dirOf(newPath);
					if (newParent) await shim.fsDriver().mkdir(this.absPath_(newParent));
					await shim.fsDriver().move(oldAbs, newAbs);
				}
				this.updateIndexPathsForFolderMove_(oldPath, newPath);
				this.recentlyRemovedPaths_.set(oldPath, Date.now());
				this.pathMapChanged_ = true;
			}
			this.index_.folders[folderId].title = folder.title;
			this.index_.folders[folderId].path = newPath;
		}

		const absPath = this.absPath_(this.index_.folders[folderId].path);
		if (!(await shim.fsDriver().isDirectory(absPath))) await shim.fsDriver().mkdir(absPath);
	}

	private updateIndexPathsForFolderMove_(oldPath: string, newPath: string) {
		const replacePrefix = (value: string) => {
			if (value === oldPath) return newPath;
			if (value.startsWith(`${oldPath}/`)) return `${newPath}${value.substring(oldPath.length)}`;
			return value;
		};
		for (const entry of Object.values(this.index_.folders)) entry.path = replacePrefix(entry.path);
		for (const entry of Object.values(this.index_.notes)) entry.path = replacePrefix(entry.path);
	}

	private async removeFolderFromVault_(folderId: string) {
		const entry = this.index_.folders[folderId];
		if (!entry) return;
		if (entry.path !== '') {
			const absPath = this.absPath_(entry.path);
			if (await shim.fsDriver().exists(absPath)) await shim.fsDriver().remove(absPath);
			const prefix = `${entry.path}/`;
			for (const [id, noteEntry] of Object.entries(this.index_.notes)) {
				if (noteEntry.path === entry.path || noteEntry.path.startsWith(prefix)) delete this.index_.notes[id];
			}
			for (const [id, folderEntry] of Object.entries(this.index_.folders)) {
				if (id !== folderId && (folderEntry.path === entry.path || folderEntry.path.startsWith(prefix))) delete this.index_.folders[id];
			}
		}
		delete this.index_.folders[folderId];
		this.pathMapChanged_ = true;
	}

	private async pruneMissingDirFolders_() {
		const folderIds = Array.from(this.foldersWithMissingDir_);
		const loaded = await Promise.all(folderIds.map(id => Folder.load(id)));
		const folders = loaded.filter(folder => !!folder);
		folders.sort((a, b) => (this.index_.folders[b.id]?.path.split('/').length || 0) - (this.index_.folders[a.id]?.path.split('/').length || 0));

		for (const folder of folders) {
			if (folder.deleted_time > 0) {
				delete this.index_.folders[folder.id];
				this.foldersWithMissingDir_.delete(folder.id);
				continue;
			}
			const noteCount = await Note.db().selectOne('SELECT count(*) as total FROM notes WHERE parent_id = ? AND deleted_time = 0 AND is_conflict = 0', [folder.id]) as { total: number };
			const childFolders = await Folder.db().selectAll('SELECT id FROM folders WHERE parent_id = ? AND deleted_time = 0', [folder.id]) as { id: string }[];
			if (Number(noteCount.total) === 0 && childFolders.length === 0) {
				await Folder.delete(folder.id);
				delete this.index_.folders[folder.id];
				this.foldersWithMissingDir_.delete(folder.id);
			}
		}
	}

	private async ensureRootFolder_(): Promise<string> {
		for (const [id, entry] of Object.entries(this.index_.folders)) {
			if (entry.path !== '') continue;
			const existing = await Folder.load(id);
			if (existing && existing.deleted_time === 0) {
				if (Setting.value('localVault.rootFolderId') !== id) Setting.setValue('localVault.rootFolderId', id);
				return id;
			}
			await Folder.save({ id, title: entry.title, parent_id: '' }, { isNew: true });
			Setting.setValue('localVault.rootFolderId', id);
			return id;
		}
		const savedRootFolderId = Setting.value('localVault.rootFolderId');
		if (savedRootFolderId) {
			const savedRootFolder = await Folder.load(savedRootFolderId);
			if (savedRootFolder && savedRootFolder.deleted_time === 0) {
				this.index_.folders[savedRootFolderId] = { path: '', title: savedRootFolder.title };
				return savedRootFolderId;
			}
		}
		const folder = await Folder.save({ title: _('Notes'), parent_id: '' });
		this.index_.folders[folder.id] = { path: '', title: folder.title };
		Setting.setValue('localVault.rootFolderId', folder.id);
		return folder.id;
	}

	public async getRootFolderId(): Promise<string> {
		return this.ensureRootFolder_();
	}

	public getNoteFilePath(noteId: string): string|null {
		const entry = this.index_.notes[noteId];
		return entry ? this.absPath_(entry.path) : null;
	}

	public getFolderPath(folderId: string): string|null {
		const entry = this.index_.folders[folderId];
		return entry ? this.absPath_(entry.path) : null;
	}

	public async prepareNotesRoot(): Promise<string> {
		const rootFolderId = await this.ensureRootFolder_();
		if (!rootFolderId) return '';

		const rootFolder = await Folder.load(rootFolderId);
		if (rootFolder.title !== _('Notes')) {
			await Folder.save({ id: rootFolderId, title: _('Notes') }, { isNew: false });
		}

		const folders = await Folder.all({ includeDeleted: false });
		for (const folder of folders) {
			if (folder.id === rootFolderId || folder.parent_id) continue;
			if (folder.id === getTrashFolderId() || folder.id === Folder.conflictFolderId()) continue;
			await Folder.save({ id: folder.id, parent_id: rootFolderId }, { isNew: false });
		}

		await this.mutex_.runExclusive(async () => {
			await this.saveIndex_();
		});
		return rootFolderId;
	}

	private async ensureFolderForRelDir_(relDir: string): Promise<string> {
		if (!relDir) return await this.ensureRootFolder_();
		let parentId = '';
		let currentPath = '';
		for (const segment of relDir.split('/')) {
			currentPath = currentPath ? `${currentPath}/${segment}` : segment;
			const indexedId = this.folderIdByPath_(currentPath);
			if (indexedId) {
				const existing = await Folder.load(indexedId);
				if (!existing || existing.deleted_time > 0) {
					await Folder.save({ id: indexedId, title: this.index_.folders[indexedId].title, parent_id: parentId }, { isNew: true });
				}
				parentId = indexedId;
				continue;
			}
			let folder = await Folder.loadByTitleAndParent(segment, parentId);
			if (!folder || folder.deleted_time > 0) {
				folder = await Folder.save({ title: segment, parent_id: parentId });
			}
			this.index_.folders[folder.id] = { path: currentPath, title: folder.title };
			await shim.fsDriver().mkdir(this.absPath_(currentPath));
			parentId = folder.id;
		}
		return parentId;
	}

	private async removeVaultFile_(relPath: string) {
		if (!relPath) return;
		const absPath = this.absPath_(relPath);
		if (await shim.fsDriver().exists(absPath)) {
			await shim.fsDriver().remove(absPath);
			this.recentlyRemovedPaths_.set(relPath, Date.now());
		}
	}

	private async discardIndexedNote_(noteId: string) {
		const entry = this.index_.notes[noteId];
		if (!entry) return;
		await this.removeVaultFile_(entry.path);
		delete this.index_.notes[noteId];
	}

	private async writeVaultFile_(relPath: string, content: string) {
		const absPath = this.absPath_(relPath);
		const parent = dirOf(relPath);
		if (parent) await shim.fsDriver().mkdir(this.absPath_(parent));
		const contentHash = md5(content);
		const existingHash = await shim.fsDriver().exists(absPath) ? await shim.fsDriver().md5File(absPath) : null;
		if (existingHash !== contentHash) {
			await shim.fsDriver().writeFile(absPath, content, 'utf8');
		}
		const stat = await shim.fsDriver().stat(absPath);
		this.recentlyWrittenPaths_.set(relPath, {
			mtimeMs: stat.mtime.getTime(),
			size: stat.size,
			time: Date.now(),
		});
		return { contentHash, stat };
	}

	private async syncNoteFromDb_(noteId: string) {
		const note = await Note.load(noteId);
		const entry = this.index_.notes[noteId];

		if (!note || note.deleted_time > 0 || note.is_conflict) {
			await this.discardIndexedNote_(noteId);
			return;
		}
		if (note.encryption_applied || note.is_locked || note.parent_id === getTrashFolderId() || note.parent_id === Folder.conflictFolderId()) {
			return;
		}

		let folderPath = this.index_.folders[note.parent_id]?.path;
		if (folderPath === undefined) {
			folderPath = note.parent_id ? await this.ensureFolderIndexForDb_(note.parent_id) : '';
		}

		const ext = note.markup_language === MarkupToHtml.MARKUP_LANGUAGE_HTML ? 'html' : 'md';
		const currentPath = entry?.path || null;
		const titleChanged = !entry || entry.title !== note.title;
		const dirChanged = !currentPath || dirOf(currentPath) !== folderPath;
		const extChanged = !currentPath || extOf(currentPath) !== ext;

		let targetPath = currentPath;
		if (!currentPath || titleChanged || dirChanged || extChanged) {
			const base = currentPath && !titleChanged ? filename(basename(currentPath)) : friendlySafeFilename(note.title || _('Untitled'), null);
			const desired = folderPath ? `${folderPath}/${base}.${ext}` : `${base}.${ext}`;
			targetPath = desired === currentPath ? currentPath : await this.uniqueVaultPath_(desired, this.reservedPaths_({ noteId }));
		}

		if (currentPath && targetPath !== currentPath) {
			const oldAbs = this.absPath_(currentPath);
			const newAbs = this.absPath_(targetPath);
			if (await shim.fsDriver().exists(oldAbs)) {
				const parent = dirOf(targetPath);
				if (parent) await shim.fsDriver().mkdir(this.absPath_(parent));
				await shim.fsDriver().move(oldAbs, newAbs);
				this.recentlyRemovedPaths_.set(currentPath, Date.now());
				this.recentlyWrittenPaths_.set(targetPath, { mtimeMs: 0, size: 0, time: Date.now() });
			}
			this.pathMapChanged_ = true;
		}

		this.index_.notes[noteId] = {
			path: targetPath,
			title: note.title,
			fileHash: entry?.fileHash || null,
			dbUpdatedTime: entry?.dbUpdatedTime || 0,
			fileMtimeMs: entry?.fileMtimeMs || 0,
			fileSize: entry?.fileSize || 0,
		};

		const tags = await Tag.tagsByNoteId(note.id);
		const tagTitles = tags.map(tag => tag.title).sort();
		const body = await this.convertNoteBodyToVault_(note.body, targetPath);
		const content = `---\n${noteToFrontMatter(note, tagTitles)}---\n\n${body}`;
		const written = await this.writeVaultFile_(targetPath, content);

		this.index_.notes[noteId] = {
			path: targetPath,
			title: note.title,
			fileHash: written.contentHash,
			dbUpdatedTime: note.updated_time,
			fileMtimeMs: written.stat.mtime.getTime(),
			fileSize: written.stat.size,
		};
	}

	private async ensureNoteIndexedForBody_(noteId: string): Promise<string|null> {
		if (this.index_.notes[noteId]) return this.index_.notes[noteId].path;
		const note = await Note.load(noteId);
		if (!note || note.deleted_time > 0 || note.is_conflict || note.encryption_applied || note.is_locked) return null;
		let folderPath = this.index_.folders[note.parent_id]?.path;
		if (folderPath === undefined) folderPath = note.parent_id ? await this.ensureFolderIndexForDb_(note.parent_id) : '';
		const ext = note.markup_language === MarkupToHtml.MARKUP_LANGUAGE_HTML ? 'html' : 'md';
		const base = friendlySafeFilename(note.title || _('Untitled'), null);
		const desired = folderPath ? `${folderPath}/${base}.${ext}` : `${base}.${ext}`;
		const notePath = await this.uniqueVaultPath_(desired, this.reservedPaths_({ noteId }));
		this.index_.notes[noteId] = {
			path: notePath,
			title: note.title,
			fileHash: null,
			dbUpdatedTime: note.updated_time,
			fileMtimeMs: 0,
			fileSize: 0,
		};
		this.pathMapChanged_ = true;
		if (this.active_) {
			this.scheduleOperation_(async () => {
				await this.syncNoteFromDb_(noteId);
				await this.afterVaultOperation_();
			});
		}
		return notePath;
	}

	private async ensureResourceIndexedForBody_(resourceId: string): Promise<string|null> {
		if (this.index_.resources[resourceId]) return this.index_.resources[resourceId].path;
		const resource = await Resource.load(resourceId);
		if (!resource || resource.encryption_applied || resource.is_locked) return null;
		try {
			await this.syncResourceFromDb_(resourceId);
		} catch (error) {
			logger.warn(`Could not mirror resource ${resourceId} to local vault:`, error);
			return null;
		}
		return this.index_.resources[resourceId]?.path || null;
	}

	private relativeVaultPath_(fromFile: string, targetFile: string) {
		const fromDir = dirOf(fromFile);
		const relative = path.posix.relative(fromDir || '.', targetFile);
		return relative || basename(targetFile);
	}

	private async convertNoteBodyToVault_(body: string, noteRelPath: string) {
		let output = body || '';
		const resourceIds = await Note.linkedResourceIds(output);
		for (const id of resourceIds) {
			const targetPath = await this.ensureResourceIndexedForBody_(id);
			if (!targetPath) continue;
			const relativePath = this.relativeVaultPath_(noteRelPath, targetPath);
			output = output.replace(new RegExp(`:/${id}`, 'gi'), markdownUtils.escapeLinkUrl(relativePath));
		}
		const noteIds = await Note.linkedNoteIds(output);
		for (const id of noteIds) {
			const targetPath = await this.ensureNoteIndexedForBody_(id);
			if (!targetPath) continue;
			const relativePath = this.relativeVaultPath_(noteRelPath, targetPath);
			output = output.replace(new RegExp(`:/${id}`, 'gi'), markdownUtils.escapeLinkUrl(relativePath));
		}
		return output;
	}

	private async createConflictNote_(note: NoteEntity) {
		const loaded = await Note.load(note.id);
		if (!loaded) return;
		try {
			this.suppressAllModelEvents_ = true;
			await Note.createConflictNote(loaded, ItemChange.SOURCE_UNSPECIFIED);
		} catch (error) {
			logger.warn(`Could not create conflict note for ${note.id}:`, error);
		} finally {
			this.suppressAllModelEvents_ = false;
		}
	}

	private async moveNoteToTrash_(noteId: string) {
		const now = Date.now();
		this.suppressed_.add(this.itemKey_(ModelType.Note, noteId));
		try {
			await Note.save({
				id: noteId,
				deleted_time: now,
				updated_time: now,
				user_updated_time: now,
			}, { isNew: false, autoTimestamp: false });
		} finally {
			this.suppressed_.delete(this.itemKey_(ModelType.Note, noteId));
		}
	}

	private async reconcileNotes_() {
		const allDbNotes = await Note.all({
			fields: ['id', 'title', 'body', 'parent_id', 'updated_time', 'deleted_time', 'is_conflict', 'encryption_applied', 'is_locked', 'markup_language'],
		});
		const allDbNotesById = new Map<string, NoteEntity>();
		for (const note of allDbNotes) allDbNotesById.set(note.id, note);

		const activeDbNotes = allDbNotes.filter(note => !note.deleted_time && !note.is_conflict && !note.encryption_applied && !note.is_locked && note.parent_id !== getTrashFolderId() && note.parent_id !== Folder.conflictFolderId());
		const files = await this.scanVaultNoteFiles_();
		const filesById = new Map<string, VaultNoteFileInfo>();
		const filesByPath = new Map<string, VaultNoteFileInfo>();
		for (const file of files) {
			filesByPath.set(file.relPath, file);
			if (file.id && !filesById.has(file.id)) filesById.set(file.id, file);
		}

		const ctx: ImportContext = {
			pathToNoteId: new Map(),
			pathToResourceId: new Map(),
			inProgress: new Set(),
		};
		const handledPaths = new Set<string>();

		for (const note of activeDbNotes) {
			const entry = this.index_.notes[note.id];
			const file = filesById.get(note.id) || (entry ? filesByPath.get(entry.path) : null);
			if (file) handledPaths.add(file.relPath);

			if (!file) {
				if (entry) {
					const dbChanged = entry.dbUpdatedTime !== note.updated_time;
					if (dbChanged || !entry.fileHash) {
						await this.syncNoteFromDb_(note.id);
					} else {
						await this.moveNoteToTrash_(note.id);
						delete this.index_.notes[note.id];
						this.pathMapChanged_ = true;
					}
				} else {
					await this.syncNoteFromDb_(note.id);
				}
				continue;
			}

			if (entry) {
				const dbChanged = entry.dbUpdatedTime !== note.updated_time;
				const fileChanged = !!entry.fileHash && !!file.contentHash && entry.fileHash !== file.contentHash;
				const pathChanged = entry.path !== file.relPath;
				if (dbChanged && fileChanged) {
					if (!await this.noteContentMatchesFile_(note, file, ctx)) {
						await this.createConflictNote_(note);
					}
					await this.importNoteFile_(file.relPath, ctx, file);
					this.pathMapChanged_ = true;
				} else if (fileChanged) {
					await this.importNoteFile_(file.relPath, ctx, file);
					if (pathChanged) this.pathMapChanged_ = true;
				} else if (dbChanged) {
					await this.syncNoteFromDb_(note.id);
				} else if (pathChanged) {
					await this.importNoteFile_(file.relPath, ctx, file);
					this.pathMapChanged_ = true;
				} else {
					entry.fileMtimeMs = file.stat.mtime.getTime();
					entry.fileSize = file.stat.size;
					if (file.contentHash) entry.fileHash = file.contentHash;
				}
			} else {
				await this.importNoteFile_(file.relPath, ctx, file);
			}
		}

		for (const [id, entry] of Object.entries(this.index_.notes)) {
			const dbNote = allDbNotesById.get(id);
			if (dbNote) {
				if (dbNote.deleted_time > 0 || dbNote.is_conflict) {
					await this.removeVaultFile_(entry.path);
					delete this.index_.notes[id];
				}
				continue;
			}
			if (!filesById.get(id)) delete this.index_.notes[id];
		}

		for (const file of files) {
			if (handledPaths.has(file.relPath)) continue;
			if (file.id && activeDbNotes.find(note => note.id === file.id)) continue;
			await this.importNoteFile_(file.relPath, ctx, file);
			this.pathMapChanged_ = true;
		}
	}

	private async noteContentMatchesFile_(note: NoteEntity, file: VaultNoteFileInfo, ctx: ImportContext): Promise<boolean> {
		if (!file.parsed) return false;

		const baseTitle = filename(basename(file.relPath));
		const moved = this.index_.notes[note.id].path !== file.relPath;
		const title = moved ? baseTitle : (file.parsed.metadata.title || baseTitle || _('Untitled'));
		if (note.title !== title) return false;

		const body = await this.resolveVaultLinks_(file.parsed.metadata.body || '', file.relPath, ctx);
		return (note.body || '') === body;
	}

	private async scanVaultNoteFiles_() {
		const stats = await shim.fsDriver().readDirStats(this.vaultPath_, { recursive: true });
		const output: VaultNoteFileInfo[] = [];
		for (const stat of stats) {
			if (stat.isDirectory()) continue;
			const relPath = toForwardSlashes(stat.path);
			if (!this.isVaultNotePath_(relPath)) continue;
			const absPath = this.absPath_(relPath);
			const indexed = this.noteEntryByPath_(relPath);
			const unchanged = indexed && indexed[1].fileHash && indexed[1].fileMtimeMs === stat.mtime.getTime() && indexed[1].fileSize === stat.size;
			if (unchanged) {
				output.push({
					relPath,
					absPath,
					stat,
					id: indexed[0],
					contentHash: indexed[1].fileHash,
					parsed: null,
				});
				continue;
			}
			const content = await shim.fsDriver().readFile(absPath, 'utf8');
			const parsed = parse(stripBom(content));
			output.push({
				relPath,
				absPath,
				stat,
				id: parsed.metadata.id || indexed?.[0] || null,
				contentHash: md5(content),
				parsed,
			});
		}
		return output;
	}

	private async importNoteFile_(relPath: string, ctx: ImportContext, fileInfo: VaultNoteFileInfo = null): Promise<string> {
		if (ctx.pathToNoteId.has(relPath)) return ctx.pathToNoteId.get(relPath);

		const absPath = this.absPath_(relPath);
		const stat = fileInfo?.stat || await shim.fsDriver().stat(absPath);
		if (!stat) throw new Error(`Could not read ${absPath}`);

		let parsed = fileInfo?.parsed || null;
		if (!parsed) {
			const content = await shim.fsDriver().readFile(absPath, 'utf8');
			parsed = parse(stripBom(content));
		}
		const hasFrontMatter = 'is_todo' in parsed.metadata;

		const indexedByPath = this.noteEntryByPath_(relPath);
		let id = parsed.metadata.id && isItemId(parsed.metadata.id) ? parsed.metadata.id : null;
		if (id) {
			const existingForId = this.index_.notes[id];
			if (existingForId && existingForId.path !== relPath && await shim.fsDriver().exists(this.absPath_(existingForId.path))) id = null;
			if (id && Array.from(ctx.pathToNoteId.entries()).some(([p, value]) => p !== relPath && value === id)) id = null;
			if (id) {
				const existingNote = await Note.load(id);
				if (existingNote && existingNote.is_conflict) id = null;
			}
		}
		if (!id) id = indexedByPath?.[0] || BaseModel.generateUuid();

		if (ctx.inProgress.has(relPath)) return id;
		ctx.pathToNoteId.set(relPath, id);
		ctx.inProgress.add(relPath);

		const oldEntry = this.index_.notes[id];
		const moved = oldEntry && oldEntry.path !== relPath;
		const baseTitle = filename(basename(relPath));
		const title = moved ? baseTitle : (parsed.metadata.title || baseTitle || _('Untitled'));

		try {
			const folderId = await this.ensureFolderForRelDir_(dirOf(relPath));
			const body = await this.resolveVaultLinks_(parsed.metadata.body || '', relPath, ctx);

			const existingNote = await Note.load(id);
			const isNew = !existingNote;
			const updatedTime = Math.max(parsed.metadata.user_updated_time || 0, stat.mtime.getTime());
			const createdTime = parsed.metadata.user_created_time || stat.birthtime.getTime() || Date.now();

			const noteFields: NoteEntity = {
				id,
				title,
				parent_id: folderId,
				body,
				updated_time: updatedTime,
				created_time: createdTime,
				user_updated_time: updatedTime,
				user_created_time: createdTime,
				markup_language: extOf(relPath) === 'html' ? MarkupToHtml.MARKUP_LANGUAGE_HTML : MarkupToHtml.MARKUP_LANGUAGE_MARKDOWN,
				deleted_time: 0,
			};
			if (hasFrontMatter) {
				noteFields.is_todo = parsed.metadata.is_todo;
				if ('todo_due' in parsed.metadata) noteFields.todo_due = parsed.metadata.todo_due;
				if ('todo_completed' in parsed.metadata) noteFields.todo_completed = parsed.metadata.todo_completed;
				noteFields.source_url = parsed.metadata.source_url || '';
				if ('author' in parsed.metadata) noteFields.author = parsed.metadata.author;
				if ('latitude' in parsed.metadata) noteFields.latitude = parsed.metadata.latitude;
				if ('longitude' in parsed.metadata) noteFields.longitude = parsed.metadata.longitude;
				if ('altitude' in parsed.metadata) noteFields.altitude = parsed.metadata.altitude;
			}

			this.suppressed_.add(this.itemKey_(ModelType.Note, id));
			const saved = await Note.save(noteFields, { isNew, autoTimestamp: false });

			if (hasFrontMatter) {
				this.suppressTagEvents_ = true;
				try {
					await Tag.setNoteTagsByTitles(saved.id, parsed.tags);
				} finally {
					this.suppressTagEvents_ = false;
				}
			}

			this.index_.notes[id] = {
				path: relPath,
				title: saved.title,
				fileHash: null,
				dbUpdatedTime: saved.updated_time,
				fileMtimeMs: stat.mtime.getTime(),
				fileSize: stat.size,
			};
			if (moved) this.pathMapChanged_ = true;

			await this.syncNoteFromDb_(id);
			return id;
		} finally {
			ctx.inProgress.delete(relPath);
			this.suppressed_.delete(this.itemKey_(ModelType.Note, id));
		}
	}

	private trimAnchorLink_(link: string) {
		const index = link.indexOf('#');
		return index > 0 ? link.substring(0, index) : link;
	}

	private removeQueryAndAnchor_(link: string) {
		let output = link;
		const hash = output.indexOf('#');
		if (hash >= 0) output = output.substring(0, hash);
		const query = output.indexOf('?');
		if (query >= 0) output = output.substring(0, query);
		return output;
	}

	private async resolveVaultLinks_(body: string, sourceRelPath: string, ctx: ImportContext) {
		let updated = body;
		const encodedLinks = Array.from(new Set(markdownUtils.extractFileUrls(body).concat(htmlUtils.extractFileUrls(body))));

		for (const encodedLink of encodedLinks) {
			let link = '';
			try {
				link = decodeURI(encodedLink);
			} catch (error) {
				continue;
			}
			if (isDataUrl(link) || link.startsWith(':/')) continue;
			if (/^[a-z][a-z0-9+.-]*:/i.test(link) && !link.startsWith('file:')) continue;
			const cleanLink = this.removeQueryAndAnchor_(link);
			if (!cleanLink) continue;
			const relativeToVault = this.resolveLinkWithinVault_(sourceRelPath, cleanLink);
			if (!relativeToVault) continue;
			const absTarget = this.absPath_(relativeToVault);
			if (!(await shim.fsDriver().exists(absTarget))) continue;
			const stat = await shim.fsDriver().stat(absTarget);
			if (!stat || stat.isDirectory()) continue;

			let itemId = '';
			if (isNoteExtension(extOf(relativeToVault))) {
				itemId = await this.importNoteFile_(relativeToVault, ctx);
			} else {
				itemId = await this.importResourceFile_(relativeToVault, ctx);
			}
			if (!itemId) continue;

			const linksToReplace = Array.from(new Set([link, encodedLink]));
			for (const linkToReplace of linksToReplace) {
				const quoted = pregQuote(this.trimAnchorLink_(linkToReplace));
				updated = markdownUtils.replaceResourceUrl(updated, quoted, itemId);
				updated = htmlUtils.replaceResourceUrl(updated, quoted, itemId);
			}
		}
		return updated;
	}

	private resolveLinkWithinVault_(sourceRelPath: string, link: string) {
		try {
			if (link.startsWith('file://')) {
				const filePath = decodeURI(new URL(link).pathname);
				return this.relPathFromAbs_(filePath);
			}
			const sourceDir = dirOf(sourceRelPath);
			const absSourceDir = this.absPath_(sourceDir);
			const abs = resolvePathWithinDir(this.vaultPath_, path.resolve(absSourceDir, link));
			return abs ? this.relPathFromAbs_(abs) : null;
		} catch (error) {
			return null;
		}
	}

	private async importResourceFile_(relPath: string, ctx: ImportContext): Promise<string> {
		if (ctx.pathToResourceId.has(relPath)) return ctx.pathToResourceId.get(relPath);
		const absPath = this.absPath_(relPath);
		const base = basename(relPath);
		const match = base.match(/^([0-9a-zA-Z]{32})\.(.+)$/);
		let id = match ? match[1].toLowerCase() : null;

		if (id) {
			const existing = await Resource.load(id);
			if (existing) {
				ctx.pathToResourceId.set(relPath, id);
				return id;
			}
		} else {
			id = BaseModel.generateUuid();
		}

		const indexedResource = this.index_.resources[id];
		const title = indexedResource?.title || base;
		try {
			this.suppressed_.add(this.itemKey_(ModelType.Resource, id));
			const resource = await shim.createResourceFromPath(absPath, { id, title }, { resizeLargeImages: 'never' });
			if (!resource) return '';
			this.index_.resources[id] = {
				path: this.resourceVaultRelPath_(resource),
				title: resource.title,
				mime: resource.mime || '',
				fileExtension: resource.file_extension || '',
				fileHash: null,
				fileMtimeMs: 0,
				fileSize: 0,
			};
			await this.syncResourceFromDb_(id);
			ctx.pathToResourceId.set(relPath, id);
			return id;
		} catch (error) {
			logger.warn(`Could not import resource ${relPath}:`, error);
			return '';
		} finally {
			this.suppressed_.delete(this.itemKey_(ModelType.Resource, id));
		}
	}

	private resourceVaultRelPath_(resource: ResourceEntity) {
		const ext = safeFileExtension(resource.file_extension || fileExtension(Resource.fullPath(resource)));
		return `${RESOURCES_DIR}/${resource.id}${ext ? `.${ext}` : ''}`;
	}

	private async syncResourceFromDb_(resourceId: string) {
		const resource = await Resource.load(resourceId);
		if (!resource) {
			await this.removeResourceFromVault_(resourceId);
			return;
		}
		if (resource.encryption_applied || resource.is_locked) return;

		const dbPath = Resource.fullPath(resource);
		if (!(await shim.fsDriver().exists(dbPath))) return;

		const relPath = this.resourceVaultRelPath_(resource);
		const absPath = this.absPath_(relPath);
		const dbHash = await shim.fsDriver().md5File(dbPath);
		const vaultExists = await shim.fsDriver().exists(absPath);
		const vaultHash = vaultExists ? await shim.fsDriver().md5File(absPath) : null;
		if (!vaultExists || vaultHash !== dbHash) {
			const parent = dirOf(relPath);
			if (parent) await shim.fsDriver().mkdir(this.absPath_(parent));
			await shim.fsDriver().copy(dbPath, absPath);
		}
		const stat = await shim.fsDriver().stat(absPath);
		this.index_.resources[resourceId] = {
			path: relPath,
			title: resource.title || '',
			mime: resource.mime || '',
			fileExtension: resource.file_extension || '',
			fileHash: dbHash,
			fileMtimeMs: stat.mtime.getTime(),
			fileSize: stat.size,
		};
		this.recentlyWrittenPaths_.set(relPath, { mtimeMs: stat.mtime.getTime(), size: stat.size, time: Date.now() });
	}

	private async removeResourceFromVault_(resourceId: string) {
		const entry = this.index_.resources[resourceId];
		if (!entry) return;
		await this.removeVaultFile_(entry.path);
		delete this.index_.resources[resourceId];
	}

	private async reconcileResources_() {
		const resources = await Resource.all();
		const resourcesById = new Map<string, ResourceEntity>();
		for (const resource of resources) resourcesById.set(resource.id, resource);

		for (const resource of resources) {
			if (resource.encryption_applied || resource.is_locked) continue;
			const relPath = this.resourceVaultRelPath_(resource);
			const vaultPath = this.absPath_(relPath);
			const dbPath = Resource.fullPath(resource);
			const dbExists = await shim.fsDriver().exists(dbPath);
			const vaultExists = await shim.fsDriver().exists(vaultPath);
			const entry = this.index_.resources[resource.id];
			const dbHash = dbExists ? await shim.fsDriver().md5File(dbPath) : null;
			const vaultHash = vaultExists ? await shim.fsDriver().md5File(vaultPath) : null;

			if (!dbExists && !vaultExists) continue;

			if (!dbExists && vaultExists) {
				this.suppressed_.add(this.itemKey_(ModelType.Resource, resource.id));
				try {
					await Resource.updateResourceBlobContent(resource.id, vaultPath);
				} finally {
					this.suppressed_.delete(this.itemKey_(ModelType.Resource, resource.id));
				}
				const stat = await shim.fsDriver().stat(vaultPath);
				this.index_.resources[resource.id] = {
					path: relPath,
					title: resource.title || '',
					mime: resource.mime || '',
					fileExtension: resource.file_extension || '',
					fileHash: vaultHash,
					fileMtimeMs: stat.mtime.getTime(),
					fileSize: stat.size,
				};
				continue;
			}

			if (dbExists && !vaultExists) {
				if (entry && entry.fileHash === dbHash) {
					await Resource.delete(resource.id);
					delete this.index_.resources[resource.id];
					continue;
				}
				await this.syncResourceFromDb_(resource.id);
				continue;
			}

			if (dbHash === vaultHash) {
				const stat = await shim.fsDriver().stat(vaultPath);
				this.index_.resources[resource.id] = {
					path: relPath,
					title: resource.title || '',
					mime: resource.mime || '',
					fileExtension: resource.file_extension || '',
					fileHash: vaultHash,
					fileMtimeMs: stat.mtime.getTime(),
					fileSize: stat.size,
				};
				continue;
			}

			if (!entry) {
				await this.syncResourceFromDb_(resource.id);
				continue;
			}

			const dbChanged = entry.fileHash !== dbHash;
			const vaultChanged = entry.fileHash !== vaultHash;
			if (dbChanged && vaultChanged) {
				await this.syncResourceFromDb_(resource.id);
			} else if (dbChanged) {
				await this.syncResourceFromDb_(resource.id);
			} else if (vaultChanged) {
				this.suppressed_.add(this.itemKey_(ModelType.Resource, resource.id));
				try {
					await Resource.updateResourceBlobContent(resource.id, vaultPath);
				} finally {
					this.suppressed_.delete(this.itemKey_(ModelType.Resource, resource.id));
				}
				const stat = await shim.fsDriver().stat(vaultPath);
				this.index_.resources[resource.id] = {
					path: relPath,
					title: resource.title || '',
					mime: resource.mime || '',
					fileExtension: resource.file_extension || '',
					fileHash: vaultHash,
					fileMtimeMs: stat.mtime.getTime(),
					fileSize: stat.size,
				};
			}
		}

		for (const [id, entry] of Object.entries(this.index_.resources)) {
			const resource = resourcesById.get(id);
			if (resource) continue;
			const absPath = this.absPath_(entry.path);
			if (!(await shim.fsDriver().exists(absPath))) {
				delete this.index_.resources[id];
				continue;
			}
			const base = basename(entry.path);
			const match = base.match(/^([0-9a-zA-Z]{32})\.(.+)$/);
			if (!match) continue;
			try {
				this.suppressed_.add(this.itemKey_(ModelType.Resource, id));
				await shim.createResourceFromPath(absPath, { id, title: entry.title || base }, { resizeLargeImages: 'never' });
			} catch (error) {
				logger.warn(`Could not restore resource ${id} from local vault:`, error);
			} finally {
				this.suppressed_.delete(this.itemKey_(ModelType.Resource, id));
			}
		}
	}

	private async reconcileAll_(isStartup: boolean) {
		this.foldersWithMissingDir_.clear();
		await this.reconcileFolders_();
		await this.reconcileNotes_();
		await this.pruneMissingDirFolders_();
		await this.reconcileResources_();
		if (this.pathMapChanged_) {
			this.pathMapChanged_ = false;
			await this.rewriteAllNoteFiles_();
		}
		await this.saveIndex_();
		if (isStartup) logger.info(`Local vault ready: ${this.vaultPath_}`);
	}

	private async rewriteAllNoteFiles_() {
		const notes = await Note.all({ fields: ['id'], includeDeleted: false });
		for (const note of notes) {
			if (!note.id) continue;
			await this.syncNoteFromDb_(note.id);
		}
	}

	private async startWatcher_() {
		if (!this.watchEnabled_ || !this.vaultPath_) return;
		await this.stopWatcher_();
		this.watcher_ = chokidar.watch(this.vaultPath_, {
			ignoreInitial: true,
			ignored: (p: string) => {
				const rel = this.relPathFromAbs_(p);
				if (rel === null || rel === '') return false;
				const parts = rel.split('/');
				if (parts[0] === META_DIR) return true;
				return parts.some(part => part.startsWith('.'));
			},
		});
		this.watcher_.on('all', (event: string, filePath: string) => {
			const relPath = this.relPathFromAbs_(filePath);
			if (relPath === null) return;
			this.watcherEvents_.push({ event, relPath });
			if (this.watcherTimer_) clearTimeout(this.watcherTimer_);
			this.watcherTimer_ = setTimeout(() => {
				this.watcherTimer_ = null;
				this.flushWatcherEvents_();
			}, 500);
		});
	}

	private async stopWatcher_() {
		if (this.watcherTimer_) {
			clearTimeout(this.watcherTimer_);
			this.watcherTimer_ = null;
		}
		if (this.watcher_) {
			try {
				await this.watcher_.close();
			} catch (error) {
				logger.warn('Could not close local vault watcher:', error);
			}
			this.watcher_ = null;
		}
	}

	private flushWatcherEvents_() {
		const events = this.watcherEvents_.splice(0);
		if (!events.length) return;
		this.scheduleOperation_(async () => {
			const needsReconcile = await this.watcherEventsRequireReconcile_(events);
			if (needsReconcile) await this.reconcileAll_(false);
		});
	}

	private async watcherEventsRequireReconcile_(events: { event: string; relPath: string }[]) {
		for (const event of events) {
			if (event.event === 'unlink' || event.event === 'unlinkDir') {
				const removedAt = this.recentlyRemovedPaths_.get(event.relPath);
				if (removedAt && Date.now() - removedAt < 5000) continue;
				return true;
			}
			if (event.event === 'addDir') return true;
			if (event.event === 'add' || event.event === 'change') {
				const recent = this.recentlyWrittenPaths_.get(event.relPath);
				if (recent && Date.now() - recent.time < 5000) {
					const absPath = this.absPath_(event.relPath);
					if (await shim.fsDriver().exists(absPath)) {
						const stat = await shim.fsDriver().stat(absPath);
						if (stat && stat.mtime.getTime() === recent.mtimeMs && stat.size === recent.size) continue;
					}
				}
				return true;
			}
			return true;
		}
		return false;
	}
}
