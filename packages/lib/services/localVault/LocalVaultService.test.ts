import * as fs from 'fs-extra';
import { createNoteAndResource, createTempDir, msleep, setupDatabaseAndSynchronizer, supportDir, switchClient } from '../../testing/test-utils';
import LocalVaultService from './LocalVaultService';
import Setting from '../../models/Setting';
import Note from '../../models/Note';
import Folder from '../../models/Folder';
import Tag from '../../models/Tag';
import shim from '../../shim';
import Resource from '../../models/Resource';
import { parse } from '../../utils/frontMatter';
import { join } from 'path';
import { homedir } from 'os';
import { _ } from '../../locale';
import { toForwardSlashes } from '../../path-utils';

describe('LocalVaultService', () => {
	let vaultPath: string;
	let service: LocalVaultService;
	const originalVaultPath = Setting.value('localVault.path');

	beforeEach(async () => {
		await setupDatabaseAndSynchronizer(1);
		await switchClient(1);
		vaultPath = await createTempDir();
		Setting.setValue('localVault.path', vaultPath);
	});

	afterEach(async () => {
		if (service) {
			await service.shutdown();
			service = null;
		}
		await fs.remove(vaultPath);
		Setting.setValue('localVault.path', originalVaultPath);
	});

	it('should use the Joplins folders as default storage locations', () => {
		expect(Setting.metadata()['localVault.path'].value).toBe(join(homedir(), 'Joplins', 'Vault'));
		expect(Setting.metadata()['localVault.exportPath'].value).toBe(join(homedir(), 'Joplins', 'Export'));
	});

	it('should create a notes root folder and move top-level folders under it', async () => {
		const folder = await Folder.save({ title: 'Top-level folder' });

		service = new LocalVaultService();
		await service.initialize({ watch: false });

		const rootFolderId = await service.prepareNotesRoot();
		const rootFolder = await Folder.load(rootFolderId);
		const movedFolder = await Folder.load(folder.id);

		expect(rootFolder.title).toBe(_('Notes'));
		expect(movedFolder.parent_id).toBe(rootFolderId);
	});

	it('should export notebooks, notes, tags and resources to the vault', async () => {
		const folder = await Folder.save({ title: 'Notebook' });
		const note = await Note.save({ title: 'Hello', body: 'Original body', parent_id: folder.id });
		await Tag.setNoteTagsByTitles(note.id, ['tag1']);
		const noteWithResource = await Note.save({ title: 'With image', parent_id: folder.id });
		const attached = await shim.attachFileToNote(noteWithResource, `${supportDir}/photo.jpg`);
		const resourceId = attached.body.match(/:(\/[0-9a-zA-Z]{32})/)[1].substring(1);

		service = new LocalVaultService();
		await service.initialize({ watch: false });

		expect(await shim.fsDriver().exists(`${vaultPath}/Notebook/Hello.md`)).toBe(true);
		expect(await shim.fsDriver().exists(`${vaultPath}/Notebook/With image.md`)).toBe(true);
		expect(await shim.fsDriver().exists(`${vaultPath}/_resources/${resourceId}.jpg`)).toBe(true);
		expect(await shim.fsDriver().exists(`${vaultPath}/.joplin/index.json`)).toBe(true);

		const content = await shim.fsDriver().readFile(`${vaultPath}/Notebook/Hello.md`, 'utf8');
		const parsed = parse(content);
		expect(parsed.metadata.id).toBe(note.id);
		expect(parsed.metadata.title).toBe('Hello');
		expect(parsed.tags).toEqual(['tag1']);
		expect(parsed.metadata.body).toContain('Original body');

		const resourceNoteContent = await shim.fsDriver().readFile(`${vaultPath}/Notebook/With image.md`, 'utf8');
		expect(resourceNoteContent).toContain(`_resources/${resourceId}.jpg`);
		expect(resourceNoteContent).not.toContain(`:/${resourceId}`);
	});

	it('should return the path of a note file', async () => {
		const folder = await Folder.save({ title: 'Notebook' });
		const note = await Note.save({ title: 'My note', body: 'Body', parent_id: folder.id });

		service = new LocalVaultService();
		await service.initialize({ watch: false });

		const expectedPath = toForwardSlashes(shim.fsDriver().resolve(`${vaultPath}/Notebook/My note.md`));
		expect(service.getNoteFilePath(note.id)).toBe(expectedPath);
		expect(service.getNoteFilePath('missing')).toBe(null);
	});

	it('should return the path of a folder', async () => {
		const folder = await Folder.save({ title: 'Notebook' });

		service = new LocalVaultService();
		await service.initialize({ watch: false });

		const expectedPath = toForwardSlashes(shim.fsDriver().resolve(`${vaultPath}/Notebook`));
		expect(service.getFolderPath(folder.id)).toBe(expectedPath);
		expect(service.getFolderPath('missing')).toBe(null);
	});

	it('should use relative note links in files and resolve them on import', async () => {
		const folder = await Folder.save({ title: 'Notebook' });
		const noteB = await Note.save({ title: 'Target note', body: 'Target', parent_id: folder.id });
		const noteA = await Note.save({ title: 'Source note', body: `[Target](:/${noteB.id})`, parent_id: folder.id });

		service = new LocalVaultService();
		await service.initialize({ watch: false });

		const sourceFile = `${vaultPath}/Notebook/Source note.md`;
		let content = await shim.fsDriver().readFile(sourceFile, 'utf8');
		expect(parse(content).metadata.id).toBe(noteA.id);
		expect(content).toContain('Target%20note.md');
		expect(content).not.toContain(`:/${noteB.id}`);

		const newNoteFile = `${vaultPath}/Notebook/Imported link.md`;
		await shim.fsDriver().writeFile(newNoteFile, `[Target](${encodeURI('Target note.md')})`, 'utf8');
		await service.reconcile();

		const imported = (await Note.all()).find(n => n.title === 'Imported link');
		expect(imported).toBeTruthy();
		expect(imported.body).toContain(`:/${noteB.id}`);
		expect(imported.parent_id).toBe(folder.id);
		content = await shim.fsDriver().readFile(sourceFile, 'utf8');
		expect(content).toContain('Target%20note.md');
	});

	it('should reflect edits made in Joplin in the vault files', async () => {
		const folder = await Folder.save({ title: 'Notebook' });
		const note = await Note.save({ title: 'My note', body: 'Old body', parent_id: folder.id });

		service = new LocalVaultService();
		await service.initialize({ watch: false });

		await Note.save({ id: note.id, title: 'Renamed', body: 'New body' });
		await service.reconcile();

		const content = await shim.fsDriver().readFile(`${vaultPath}/Notebook/Renamed.md`, 'utf8');
		expect(content).toContain('New body');
		expect(content).not.toContain('Old body');
		expect(await shim.fsDriver().exists(`${vaultPath}/Notebook/My note.md`)).toBe(false);
	});

	it('should not create a conflict when only the updated metadata changed', async () => {
		const folder = await Folder.save({ title: 'Notebook' });
		const note = await Note.save({ title: 'Same note', body: 'Same body', parent_id: folder.id });

		service = new LocalVaultService();
		await service.initialize({ watch: false });
		await service.shutdown();
		service = null;

		await Note.save({ id: note.id, title: note.title, body: note.body });
		const filePath = `${vaultPath}/Notebook/Same note.md`;
		const content = await shim.fsDriver().readFile(filePath, 'utf8');
		await shim.fsDriver().writeFile(filePath, content.replace(/^updated: .*$/m, 'updated: 2030-01-01 00:00:00Z'), 'utf8');

		service = new LocalVaultService();
		await service.initialize({ watch: false });
		await service.reconcile();

		expect(await Note.conflictedCount()).toBe(0);
		expect((await Note.load(note.id)).body).toBe('Same body');
	});

	it('should create a conflict when both the note and file content changed', async () => {
		const folder = await Folder.save({ title: 'Notebook' });
		const note = await Note.save({ title: 'Changed note', body: 'Original body', parent_id: folder.id });

		service = new LocalVaultService();
		await service.initialize({ watch: false });
		await service.shutdown();
		service = null;

		await Note.save({ id: note.id, body: 'Local body' });
		const filePath = `${vaultPath}/Notebook/Changed note.md`;
		const content = await shim.fsDriver().readFile(filePath, 'utf8');
		await shim.fsDriver().writeFile(filePath, content.replace('Original body', 'Remote body'), 'utf8');

		service = new LocalVaultService();
		await service.initialize({ watch: false });

		expect(await Note.conflictedCount()).toBe(1);
		expect((await Note.load(note.id)).body).toBe('Remote body');
		expect((await Note.conflictedNotes())[0].body).toBe('Local body');
	});

	it('should import external note edits back into Joplin', async () => {
		const folder = await Folder.save({ title: 'Notebook' });
		const note = await Note.save({ title: 'External edit', body: 'Original body', parent_id: folder.id });

		service = new LocalVaultService();
		await service.initialize({ watch: false });

		const filePath = `${vaultPath}/Notebook/External edit.md`;
		const content = await shim.fsDriver().readFile(filePath, 'utf8');
		await shim.fsDriver().writeFile(filePath, content.replace('Original body', 'Edited outside Joplin'), 'utf8');
		await service.reconcile();

		const updated = await Note.load(note.id);
		expect(updated.body).toContain('Edited outside Joplin');
	});

	it('should import new markdown files and folders from the vault', async () => {
		service = new LocalVaultService();
		await service.initialize({ watch: false });

		await shim.fsDriver().mkdir(`${vaultPath}/External notebook`);
		await shim.fsDriver().writeFile(`${vaultPath}/External notebook/From disk.md`, 'This note came from the file system.', 'utf8');
		await service.reconcile();

		const folder = await Folder.loadByTitle('External notebook');
		expect(folder).toBeTruthy();
		const note = (await Note.all()).find(n => n.title === 'From disk');
		expect(note).toBeTruthy();
		expect(note.parent_id).toBe(folder.id);
		expect(note.body).toContain('This note came from the file system.');
	});

	it('should rebuild the SQLite cache from the vault', async () => {
		const folder = await Folder.save({ title: 'Notebook' });
		const note = await Note.save({ title: 'Cache test', body: 'Stored as a file', parent_id: folder.id });

		service = new LocalVaultService();
		await service.initialize({ watch: false });
		await service.shutdown();

		const notes = await Note.all();
		for (const n of notes) await Note.delete(n.id);
		const folders = await Folder.all();
		for (const f of folders) await Folder.delete(f.id);

		service = new LocalVaultService();
		await service.initialize({ watch: false });

		const restored = await Note.load(note.id);
		expect(restored).toBeTruthy();
		expect(restored.title).toBe('Cache test');
		expect(restored.body).toContain('Stored as a file');
		expect(await Folder.load(folder.id)).toBeTruthy();
	});

	it('should propagate external folder renames', async () => {
		const folder = await Folder.save({ title: 'Old notebook' });
		const note = await Note.save({ title: 'A note', body: 'Body', parent_id: folder.id });

		service = new LocalVaultService();
		await service.initialize({ watch: false });

		await shim.fsDriver().move(`${vaultPath}/Old notebook`, `${vaultPath}/New notebook`);
		await service.reconcile();

		const newFolder = await Folder.loadByTitle('New notebook');
		expect(newFolder).toBeTruthy();
		const updatedNote = await Note.load(note.id);
		expect(updatedNote.parent_id).toBe(newFolder.id);
		expect(await Folder.load(folder.id)).toBeFalsy();
	});

	it('should move notes to the trash when their file is deleted externally', async () => {
		const folder = await Folder.save({ title: 'Notebook' });
		const note = await Note.save({ title: 'To delete', body: 'Body', parent_id: folder.id });

		service = new LocalVaultService();
		await service.initialize({ watch: false });
		await shim.fsDriver().remove(`${vaultPath}/Notebook/To delete.md`);
		await service.reconcile();

		expect((await Note.load(note.id)).deleted_time).toBeGreaterThan(0);
	});

	it('should import external resource edits back into Joplin', async () => {
		const folder = await Folder.save({ title: 'Notebook' });
		const created = await createNoteAndResource({ parentId: folder.id });
		const newContent = Buffer.from('edited attachment content');

		service = new LocalVaultService();
		await service.initialize({ watch: false });
		const resourcePath = `${vaultPath}/_resources/${created.resource.id}.${created.resource.file_extension}`;
		await fs.writeFile(resourcePath, newContent);
		await service.reconcile();

		const resource = await Resource.load(created.resource.id);
		expect(resource.size).toBe(newContent.length);
		expect(await shim.fsDriver().readFile(Resource.fullPath(resource), 'Buffer')).toEqual(newContent);
	});

	it('should mirror Joplin edits while the service is active', async () => {
		const folder = await Folder.save({ title: 'Notebook' });
		const note = await Note.save({ title: 'Live update', body: 'Before', parent_id: folder.id });

		service = new LocalVaultService();
		await service.initialize({ watch: false });
		await Note.save({ id: note.id, body: 'After' });

		const filePath = `${vaultPath}/Notebook/Live update.md`;
		let content = '';
		for (let i = 0; i < 50; i++) {
			content = await shim.fsDriver().readFile(filePath, 'utf8');
			if (content.includes('After')) break;
			await msleep(100);
		}
		expect(content).toContain('After');
	});

	it('should remove resources deleted externally', async () => {
		const folder = await Folder.save({ title: 'Notebook' });
		const created = await createNoteAndResource({ parentId: folder.id });

		service = new LocalVaultService();
		await service.initialize({ watch: false });
		await shim.fsDriver().remove(`${vaultPath}/_resources/${created.resource.id}.${created.resource.file_extension}`);
		await service.reconcile();

		expect(await Resource.load(created.resource.id)).toBeFalsy();
	});

	it('should detect external edits while watching the vault', async () => {
		const folder = await Folder.save({ title: 'Notebook' });
		const note = await Note.save({ title: 'Watched', body: 'Initial', parent_id: folder.id });

		service = new LocalVaultService();
		await service.initialize({ watch: true });
		const filePath = `${vaultPath}/Notebook/Watched.md`;
		const content = await shim.fsDriver().readFile(filePath, 'utf8');
		await msleep(600);
		await shim.fsDriver().writeFile(filePath, content.replace('Initial', 'Changed while watching'), 'utf8');

		let updated = null;
		for (let i = 0; i < 100; i++) {
			updated = await Note.load(note.id);
			if (updated.body.includes('Changed while watching')) break;
			await msleep(100);
		}
		expect(updated.body).toContain('Changed while watching');
	});

	it('should not open a vault that is already in use by another instance', async () => {
		const folder = await Folder.save({ title: 'Notebook' });
		const note = await Note.save({ title: 'In use', body: 'Body', parent_id: folder.id });

		service = new LocalVaultService();
		await service.initialize({ watch: false });

		const secondService = new LocalVaultService();
		try {
			await secondService.initialize({ watch: false });
			expect(secondService.getNoteFilePath(note.id)).toBe(null);
		} finally {
			await secondService.shutdown();
		}

		await service.shutdown();
		service = null;

		const nextService = new LocalVaultService();
		try {
			await nextService.initialize({ watch: false });
			expect(nextService.getNoteFilePath(note.id)).toBeTruthy();
		} finally {
			await nextService.shutdown();
		}
	});
});
