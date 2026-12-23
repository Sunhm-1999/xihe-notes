import { _ } from '@joplin/lib/locale';
import bridge from '../bridge';
import type { CloudDirectoryEntry } from './types';

export const cloudDeleteConfirmationMessage = (entry: CloudDirectoryEntry) => {
	return entry.kind === 'folder'
		? _('Delete folder "%s" and everything in it? This cannot be undone.', entry.name)
		: _('Delete file "%s"? This cannot be undone.', entry.name);
};

export const cloudDeleteSuccessMessage = (entry: CloudDirectoryEntry) => {
	return entry.kind === 'folder' ? _('Folder deleted') : _('File deleted');
};

export const cloudDeleteErrorMessage = (entry: CloudDirectoryEntry, error: Error) => {
	return entry.kind === 'folder'
		? _('Failed to delete folder: %s', error.message)
		: _('Failed to delete file: %s', error.message);
};

const deleteCloudEntry = async (entry: CloudDirectoryEntry) => {
	const confirmed = bridge().showConfirmMessageBox(cloudDeleteConfirmationMessage(entry), {
		buttons: [_('Delete'), _('Cancel')],
		defaultId: 1,
	});
	if (!confirmed) return false;

	if (entry.kind === 'folder') await bridge().cloudDeleteFolder(entry.key);
	else await bridge().cloudDeleteFile(entry.key);

	return true;
};

export default deleteCloudEntry;
