import * as React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { _ } from '@joplin/lib/locale';
import shim from '@joplin/lib/shim';
import CloudDirectoryPage from './CloudDirectoryPage';
import type { CloudDirectoryListing } from '../../services/cloud/types';

const mockCloudList = jest.fn();
const mockShowConfirmMessageBox = jest.fn();
const mockCloudDeleteFile = jest.fn();
const mockCloudDeleteFolder = jest.fn();

jest.mock('../../services/bridge', () => ({
	__esModule: true,
	default: () => ({
		cloudList: (...args: unknown[]) => mockCloudList(...args),
		cloudCreateFolder: jest.fn(),
		cloudFileExists: jest.fn(),
		cloudMoveFile: jest.fn(),
		showConfirmMessageBox: (...args: unknown[]) => mockShowConfirmMessageBox(...args),
		cloudDeleteFile: (...args: unknown[]) => mockCloudDeleteFile(...args),
		cloudDeleteFolder: (...args: unknown[]) => mockCloudDeleteFolder(...args),
	}),
}));

const listing: CloudDirectoryListing = {
	rootPrefix: 'joplin-notes/',
	prefix: '',
	folders: [{ kind: 'folder', name: 'notes', key: 'notes/' }],
	files: [{ kind: 'file', name: 'article.md', key: 'article.md', size: 10, lastModified: 0 }],
};

const renderPage = () => {
	const dispatch = jest.fn();
	render(<CloudDirectoryPage.WrappedComponent
		dispatch={dispatch}
		cloudDirectoryPrefix=''
		themeId={1}
	/>);
	return dispatch;
};

describe('CloudDirectoryPage', () => {
	beforeEach(() => {
		mockCloudList.mockReset().mockResolvedValue(listing);
		mockShowConfirmMessageBox.mockReset().mockReturnValue(true);
		mockCloudDeleteFile.mockReset().mockResolvedValue(undefined);
		mockCloudDeleteFolder.mockReset().mockResolvedValue(undefined);
		jest.spyOn(shim, 'showToast').mockResolvedValue(undefined);
	});

	test('deletes a confirmed file and reloads the directory', async () => {
		const dispatch = renderPage();
		const deleteButton = await screen.findByRole('button', { name: `${_('Delete')} article.md` });

		fireEvent.click(deleteButton);

		await waitFor(() => expect(mockCloudDeleteFile).toHaveBeenCalledWith('article.md'));
		expect(mockShowConfirmMessageBox.mock.calls[0][0]).toContain('article.md');
		expect(dispatch).toHaveBeenCalledWith({ type: 'CLOUD_DIRECTORY_VERSION_BUMP' });
		await waitFor(() => expect(mockCloudList).toHaveBeenCalledTimes(2));
	});

	test('deletes a confirmed folder without navigating into it', async () => {
		const dispatch = renderPage();
		const deleteButton = await screen.findByRole('button', { name: `${_('Delete')} notes` });

		fireEvent.click(deleteButton);

		await waitFor(() => expect(mockCloudDeleteFolder).toHaveBeenCalledWith('notes/'));
		expect(mockCloudDeleteFile).not.toHaveBeenCalled();
		expect(dispatch.mock.calls.map(([action]) => action.type)).not.toContain('CLOUD_DIRECTORY_OPEN');
	});

	test('navigates into a folder from its accessible name button', async () => {
		const dispatch = renderPage();

		fireEvent.click(await screen.findByRole('button', { name: 'notes' }));

		expect(dispatch).toHaveBeenCalledWith({ type: 'CLOUD_DIRECTORY_OPEN', prefix: 'notes/' });
	});
});
