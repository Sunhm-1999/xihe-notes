import * as React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { _ } from '@joplin/lib/locale';
import shim from '@joplin/lib/shim';
import SidebarTopNav from './SidebarTopNav';
import type { CloudDirectoryListing } from '../../services/cloud/types';

const mockCloudList = jest.fn();
const mockShowConfirmMessageBox = jest.fn();
const mockCloudDeleteFile = jest.fn();
const mockCloudDeleteFolder = jest.fn();

jest.mock('../../services/bridge', () => ({
	__esModule: true,
	default: () => ({
		cloudList: (...args: unknown[]) => mockCloudList(...args),
		showConfirmMessageBox: (...args: unknown[]) => mockShowConfirmMessageBox(...args),
		cloudDeleteFile: (...args: unknown[]) => mockCloudDeleteFile(...args),
		cloudDeleteFolder: (...args: unknown[]) => mockCloudDeleteFolder(...args),
	}),
}));

const rootListing: CloudDirectoryListing = {
	rootPrefix: 'joplin-notes/',
	prefix: '',
	folders: [{ kind: 'folder', name: 'notes', key: 'notes/' }],
	files: [{ kind: 'file', name: 'article.md', key: 'article.md', size: 10, lastModified: 0 }],
};

const notesListing: CloudDirectoryListing = {
	rootPrefix: 'joplin-notes/',
	prefix: 'notes/',
	folders: [],
	files: [],
};

const renderSidebar = (cloudDirectoryPrefix = '') => {
	const dispatch = jest.fn();
	render(<SidebarTopNav.WrappedComponent
		dispatch={dispatch}
		mainView='cloud'
		cloudDirectoryPrefix={cloudDirectoryPrefix}
		cloudDirectoryVersion={0}
	/>);
	return dispatch;
};

describe('SidebarTopNav', () => {
	beforeEach(() => {
		mockCloudList.mockReset().mockImplementation(async (prefix: string) => prefix === 'notes/' ? notesListing : rootListing);
		mockShowConfirmMessageBox.mockReset().mockReturnValue(true);
		mockCloudDeleteFile.mockReset().mockResolvedValue(undefined);
		mockCloudDeleteFolder.mockReset().mockResolvedValue(undefined);
		jest.spyOn(shim, 'showToast').mockResolvedValue(undefined);
		jest.spyOn(shim, 'showErrorDialog').mockResolvedValue(undefined);
	});

	test('deletes a folder and leaves the deleted directory', async () => {
		const dispatch = renderSidebar('notes/');
		const deleteButton = await screen.findByRole('button', { name: `${_('Delete')} notes` });

		fireEvent.click(deleteButton);

		await waitFor(() => expect(mockCloudDeleteFolder).toHaveBeenCalledWith('notes/'));
		expect(dispatch).toHaveBeenCalledWith({ type: 'CLOUD_DIRECTORY_OPEN', prefix: '' });
		expect(dispatch).toHaveBeenCalledWith({ type: 'CLOUD_DIRECTORY_VERSION_BUMP' });
	});

	test('deletes a file without changing the current directory', async () => {
		const dispatch = renderSidebar();
		const deleteButton = await screen.findByRole('button', { name: `${_('Delete')} article.md` });

		fireEvent.click(deleteButton);

		await waitFor(() => expect(mockCloudDeleteFile).toHaveBeenCalledWith('article.md'));
		expect(mockCloudDeleteFolder).not.toHaveBeenCalled();
		expect(dispatch.mock.calls.map(([action]) => action.type)).not.toContain('CLOUD_DIRECTORY_OPEN');
		expect(dispatch).toHaveBeenCalledWith({ type: 'CLOUD_DIRECTORY_VERSION_BUMP' });
	});
});
