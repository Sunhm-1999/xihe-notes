import * as React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { _ } from '@joplin/lib/locale';
import shim, { ToastType } from '@joplin/lib/shim';
import time from '@joplin/lib/time';
import { focus } from '@joplin/lib/utils/focusHandler';
import NavService from '@joplin/lib/services/NavService';
import bridge from '../../services/bridge';
import type { CloudDirectoryEntry, CloudDirectoryListing } from '../../services/cloud/types';
import { cloudDragDataType, cloudParentFolderPrefix, cloudParentPrefix, isValidCloudFolderName } from '../../services/cloud/CloudPathUtils';
import openCloudFilePreview from '../../services/cloud/openCloudFilePreview';
import deleteCloudEntry, { cloudDeleteErrorMessage, cloudDeleteSuccessMessage } from '../../services/cloud/deleteCloudEntry';
import { AppState } from '../../app.reducer';
import { Dispatch } from 'redux';
import { connect } from 'react-redux';
import Button, { ButtonLevel } from '../Button/Button';
import { CloudEmptyIllustration } from '../joplinsIllustrations';
import {
	JoplinsCloudFileIcon,
	JoplinsEyeIcon,
	JoplinsFolderIcon,
	JoplinsNewFolderIcon,
	JoplinsTrashIcon,
} from '../joplinsIcons';

interface Props {
	dispatch: Dispatch;
	cloudDirectoryPrefix: string;
	themeId: number;
}

const formatFileSize = (size: number) => {
	if (size < 1024) return `${size} B`;
	if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
	return `${(size / 1024 / 1024).toFixed(1)} MB`;
};

const CloudDirectoryPage: React.FC<Props> = props => {
	const prefix = props.cloudDirectoryPrefix || '';
	const [listing, setListing] = useState<CloudDirectoryListing>(null);
	const [isLoading, setIsLoading] = useState(true);
	const [error, setError] = useState('');
	const [showNewFolder, setShowNewFolder] = useState(false);
	const [newFolderName, setNewFolderName] = useState('');
	const [isCreatingFolder, setIsCreatingFolder] = useState(false);
	const [isMoving, setIsMoving] = useState(false);
	const [deletingKey, setDeletingKey] = useState<string>(null);
	const [draggedFileKey, setDraggedFileKey] = useState<string>(null);
	const [dragOverKey, setDragOverKey] = useState<string>(null);
	const loadRequestId = useRef(0);
	const newFolderInputRef = useRef<HTMLInputElement>(null);

	const loadDirectory = useCallback(async (nextPrefix: string) => {
		const requestId = ++loadRequestId.current;
		setIsLoading(true);
		setError('');
		setListing(null);
		try {
			const nextListing = await bridge().cloudList(nextPrefix);
			if (requestId !== loadRequestId.current) return;
			setListing(nextListing);
		} catch (error) {
			if (requestId !== loadRequestId.current) return;
			setError(_('Failed to load cloud directory: %s', error.message));
		} finally {
			if (requestId === loadRequestId.current) setIsLoading(false);
		}
	}, []);

	useEffect(() => {
		void loadDirectory(prefix);
	}, [prefix, loadDirectory]);

	useEffect(() => {
		if (showNewFolder) focus('CloudDirectoryDialog::newFolder', newFolderInputRef.current);
	}, [showNewFolder]);

	const navigateTo = useCallback((nextPrefix: string) => {
		setError('');
		setShowNewFolder(false);
		setNewFolderName('');
		setDragOverKey(null);
		props.dispatch({
			type: 'CLOUD_DIRECTORY_OPEN',
			prefix: nextPrefix,
		});
	}, [props.dispatch]);

	const breadcrumbs = useMemo(() => {
		const output = [{ label: _('Cloud drive'), prefix: '' }];
		let currentPrefix = '';
		for (const segment of prefix.split('/').filter(segment => !!segment)) {
			currentPrefix += `${segment}/`;
			output.push({ label: segment, prefix: currentPrefix });
		}
		return output;
	}, [prefix]);

	const entries = useMemo(() => {
		if (!listing) return [];
		return [...listing.folders, ...listing.files];
	}, [listing]);

	const beginNewFolder = useCallback(() => {
		setError('');
		setNewFolderName('');
		setShowNewFolder(true);
	}, []);

	const cancelNewFolder = useCallback(() => {
		setNewFolderName('');
		setShowNewFolder(false);
	}, []);

	const createFolder = useCallback(async () => {
		const name = newFolderName.trim();
		if (!isValidCloudFolderName(name)) {
			setError(_('Invalid folder name'));
			return;
		}

		setIsCreatingFolder(true);
		setError('');
		try {
			await bridge().cloudCreateFolder(`${prefix}${name}/`);
			setShowNewFolder(false);
			setNewFolderName('');
			void shim.showToast(_('Folder created'), { type: ToastType.Success });
			props.dispatch({ type: 'CLOUD_DIRECTORY_VERSION_BUMP' });
			await loadDirectory(prefix);
		} catch (error) {
			setError(_('Failed to create folder: %s', error.message));
		} finally {
			setIsCreatingFolder(false);
		}
	}, [loadDirectory, newFolderName, prefix, props.dispatch]);

	const deleteEntry = useCallback(async (entry: CloudDirectoryEntry) => {
		setDeletingKey(entry.key);
		setError('');
		try {
			if (!await deleteCloudEntry(entry)) return;
			void shim.showToast(cloudDeleteSuccessMessage(entry), { type: ToastType.Success });
			props.dispatch({ type: 'CLOUD_DIRECTORY_VERSION_BUMP' });
			await loadDirectory(prefix);
		} catch (error) {
			setError(cloudDeleteErrorMessage(entry, error));
		} finally {
			setDeletingKey(null);
		}
	}, [loadDirectory, prefix, props.dispatch]);

	const moveFile = useCallback(async (sourceKey: string, destinationFolderPrefix: string) => {
		if (!sourceKey || cloudParentPrefix(sourceKey) === destinationFolderPrefix) return;
		const fileName = sourceKey.split('/').pop();
		if (!fileName) return;

		const destinationKey = destinationFolderPrefix + fileName;
		setIsMoving(true);
		setError('');
		try {
			if (await bridge().cloudFileExists(destinationKey)) {
				const overwrite = bridge().showConfirmMessageBox(_('Cloud file "%s" already exists in the target folder. Overwrite it?', fileName));
				if (!overwrite) return;
			}

			await bridge().cloudMoveFile(sourceKey, destinationFolderPrefix, true);
			setDragOverKey(null);
			setDraggedFileKey(null);
			void shim.showToast(_('File moved'), { type: ToastType.Success });
			props.dispatch({ type: 'CLOUD_DIRECTORY_VERSION_BUMP' });
			await loadDirectory(prefix);
		} catch (error) {
			setError(_('Failed to move file: %s', error.message));
		} finally {
			setIsMoving(false);
		}
	}, [loadDirectory, prefix, props.dispatch]);

	const onDragStart = useCallback((event: React.DragEvent, fileKey: string) => {
		event.dataTransfer.effectAllowed = 'move';
		event.dataTransfer.setData(cloudDragDataType, fileKey);
		event.dataTransfer.setData('text/plain', fileKey);
		setDraggedFileKey(fileKey);
	}, []);

	const onDragEnd = useCallback(() => {
		setDraggedFileKey(null);
		setDragOverKey(null);
	}, []);

	const onDragOver = useCallback((event: React.DragEvent, folderKey: string) => {
		if (!draggedFileKey || cloudParentPrefix(draggedFileKey) === folderKey) return;
		event.preventDefault();
		event.dataTransfer.dropEffect = 'move';
		setDragOverKey(folderKey);
	}, [draggedFileKey]);

	const onDragLeave = useCallback((event: React.DragEvent, folderKey: string) => {
		if (event.currentTarget.contains(event.relatedTarget as Node)) return;
		if (dragOverKey === folderKey) setDragOverKey(null);
	}, [dragOverKey]);

	const onDrop = useCallback(async (event: React.DragEvent, folderKey: string) => {
		event.preventDefault();
		const sourceKey = event.dataTransfer.getData(cloudDragDataType) || draggedFileKey;
		setDragOverKey(null);
		if (!sourceKey) return;
		await moveFile(sourceKey, folderKey);
	}, [draggedFileKey, moveFile]);

	const renderBreadcrumbButton = (crumb: { label: string; prefix: string }, isCurrent: boolean) => {
		const dropProps = isCurrent ? {} : {
			onDragOver: (event: React.DragEvent) => onDragOver(event, crumb.prefix),
			onDragLeave: (event: React.DragEvent) => onDragLeave(event, crumb.prefix),
			onDrop: (event: React.DragEvent) => { void onDrop(event, crumb.prefix); },
		};

		if (isCurrent) {
			return <span key={crumb.prefix || 'root'} className="cloud-directory-crumb -current">{crumb.label}</span>;
		}

		return <button
			key={crumb.prefix || 'root'}
			type="button"
			className={`cloud-directory-crumb ${dragOverKey === crumb.prefix ? '-drag-over' : ''}`}
			onClick={() => navigateTo(crumb.prefix)}
			{...dropProps}
		>
			{crumb.label}
		</button>;
	};

	const renderRow = (entry: typeof entries[number]) => {
		const isFolder = entry.kind === 'folder';
		const isDragOver = isFolder && dragOverKey === entry.key;
		const isDeleting = deletingKey === entry.key;
		const isBusy = !!deletingKey;
		const rowClassName = [
			'cloud-directory-row',
			isFolder ? '-folder' : '-file',
			draggedFileKey === entry.key ? '-dragging' : '',
			isDragOver ? '-drag-over' : '',
		].filter(part => !!part).join(' ');

		return <div
			key={entry.key}
			className={rowClassName}
			title={isFolder ? entry.name : `${_('Double-click to preview')}\n${_('Drag to a folder to move')}`}
			onClick={isFolder ? () => { if (!isDeleting) navigateTo(entry.key); } : undefined}
			onDoubleClick={isFolder ? undefined : () => openCloudFilePreview(props.dispatch, entry)}
			draggable={!isFolder}
			onDragStart={!isFolder ? event => onDragStart(event, entry.key) : undefined}
			onDragEnd={!isFolder ? onDragEnd : undefined}
			onDragOver={isFolder ? event => onDragOver(event, entry.key) : undefined}
			onDragLeave={isFolder ? event => onDragLeave(event, entry.key) : undefined}
			onDrop={isFolder ? event => { void onDrop(event, entry.key); } : undefined}
		>
			{isFolder ? <button
				type="button"
				className="cloud-directory-row-name cloud-directory-row-open"
			>
				<span className="cloud-directory-row-icon" aria-hidden="true">
					<JoplinsFolderIcon/>
				</span>
				<span className="cloud-directory-row-title">{entry.name}</span>
			</button> : <span className="cloud-directory-row-name">
				<span className="cloud-directory-row-icon" aria-hidden="true">
					<JoplinsCloudFileIcon/>
				</span>
				<span className="cloud-directory-row-title">{entry.name}</span>
			</span>}
			<span className="cloud-directory-row-size">{isFolder ? _('Folder') : formatFileSize(entry.size)}</span>
			<span className="cloud-directory-row-modified">{isFolder ? '' : time.formatMsToLocal(entry.lastModified, 'YYYY-MM-DD HH:mm')}</span>
			<span className="cloud-directory-row-actions">
				{!isFolder && <button
					type="button"
					className="cloud-directory-row-preview"
					title={_('Preview')}
					aria-label={_('Preview')}
					onClick={event => {
						event.stopPropagation();
						openCloudFilePreview(props.dispatch, entry);
					}}
					onDoubleClick={event => event.stopPropagation()}
				>
					<JoplinsEyeIcon/>
				</button>}
				<button
					type="button"
					className="cloud-directory-row-delete"
					title={isDeleting ? _('Deleting...') : _('Delete')}
					aria-label={`${_('Delete')} ${entry.name}`}
					disabled={isBusy}
					onClick={event => {
						event.stopPropagation();
						void deleteEntry(entry);
					}}
					onDoubleClick={event => event.stopPropagation()}
				>
					{isDeleting ? <i className="fas fa-spinner fa-spin" aria-hidden="true"/> : <JoplinsTrashIcon/>}
				</button>
			</span>
		</div>;
	};

	return (
		<div className="cloud-directory cloud-directory-page">
			<div className="cloud-directory-header">
				<div className="cloud-directory-location">
					<button
						type="button"
						className="cloud-directory-up"
						onClick={() => navigateTo(cloudParentFolderPrefix(prefix))}
						disabled={!prefix}
						title={_('Up one level')}
						aria-label={_('Up one level')}
					>
						<i className="fas fa-arrow-up" aria-hidden="true"/>
					</button>
					<nav className="cloud-directory-breadcrumbs" aria-label={_('Cloud drive')}>
						{breadcrumbs.map((crumb, index) => renderBreadcrumbButton(crumb, index === breadcrumbs.length - 1))}
					</nav>
				</div>
				<div className="cloud-directory-actions">
					<Button
						type="button"
						level={ButtonLevel.Secondary}
						iconName="fas fa-sync-alt"
						tooltip={_('Refresh')}
						disabled={isLoading || isMoving || isCreatingFolder || !!deletingKey}
						onClick={() => { void loadDirectory(prefix); }}
					/>
					<Button
						type="button"
						level={ButtonLevel.Primary}
						icon={<JoplinsNewFolderIcon/>}
						title={_('New folder')}
						disabled={isLoading || isMoving || isCreatingFolder || !!deletingKey}
						onClick={beginNewFolder}
					/>
				</div>
			</div>

			{showNewFolder && (
				<div className="cloud-directory-new-folder">
					<span className="cloud-directory-new-folder-icon" aria-hidden="true"><JoplinsNewFolderIcon/></span>
					<input
						ref={newFolderInputRef}
						type="text"
						value={newFolderName}
						onChange={event => setNewFolderName(event.currentTarget.value)}
						placeholder={_('Folder name')}
						aria-label={_('Folder name')}
						onKeyDown={event => {
							if (event.key === 'Enter') {
								event.preventDefault();
								event.stopPropagation();
								if (!isCreatingFolder) void createFolder();
							} else if (event.key === 'Escape') {
								event.preventDefault();
								event.stopPropagation();
								cancelNewFolder();
							}
						}}
						disabled={isCreatingFolder}
					/>
					<Button
						type="button"
						level={ButtonLevel.Primary}
						title={_('Create')}
						disabled={isCreatingFolder || !newFolderName.trim()}
						onClick={() => { void createFolder(); }}
					/>
					<Button
						type="button"
						level={ButtonLevel.Secondary}
						title={_('Cancel')}
						disabled={isCreatingFolder}
						onClick={cancelNewFolder}
					/>
				</div>
			)}

			{error && <div className="cloud-directory-error" role="alert">
				<span>{error}</span>
				<button
					type="button"
					className="cloud-directory-error-settings"
					onClick={() => {
						void NavService.go('Config', { props: { defaultSection: 'cloudDrive' } });
					}}
				>
					{_('Cloud storage settings')}
				</button>
			</div>}

			<div className="cloud-directory-list" aria-label={_('Cloud drive')}>
				<div className="cloud-directory-list-header">
					<span>{_('Name')}</span>
					<span>{_('Size')}</span>
					<span>{_('Modified')}</span>
					<span aria-hidden="true"/>
				</div>
				{isLoading && !listing ? (
					<div className="cloud-directory-empty" role="status">
						<i className="fas fa-spinner fa-spin" aria-hidden="true"/>
						<div>{_('Loading...')}</div>
					</div>
				) : entries.length ? (
					entries.map(renderRow)
				) : !isLoading && !error ? (
					<div className="cloud-directory-empty" role="status">
						<CloudEmptyIllustration themeId={props.themeId}/>
						<div className="cloud-directory-empty-title">{_('This folder is empty')}</div>
					</div>
				) : null}
			</div>
		</div>
	);
};

const mapStateToProps = (state: AppState) => {
	return {
		cloudDirectoryPrefix: state.cloudDirectoryPrefix,
		themeId: state.settings.theme,
	};
};

export default connect(mapStateToProps)(CloudDirectoryPage);
