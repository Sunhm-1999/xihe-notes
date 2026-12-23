import type { CloudDirectoryEntry } from './types';
import deleteCloudEntry from './deleteCloudEntry';

const mockShowConfirmMessageBox = jest.fn();
const mockCloudDeleteFile = jest.fn();
const mockCloudDeleteFolder = jest.fn();

jest.mock('../bridge', () => ({
	__esModule: true,
	default: () => ({
		showConfirmMessageBox: mockShowConfirmMessageBox,
		cloudDeleteFile: mockCloudDeleteFile,
		cloudDeleteFolder: mockCloudDeleteFolder,
	}),
}));

const fileEntry: CloudDirectoryEntry = { kind: 'file', name: 'article.md', key: 'notes/article.md', size: 10, lastModified: 0 };
const folderEntry: CloudDirectoryEntry = { kind: 'folder', name: 'notes', key: 'notes/' };

describe('deleteCloudEntry', () => {
	beforeEach(() => {
		mockShowConfirmMessageBox.mockReset();
		mockCloudDeleteFile.mockReset();
		mockCloudDeleteFolder.mockReset();
	});

	test('does nothing when the confirmation is cancelled', async () => {
		mockShowConfirmMessageBox.mockReturnValue(false);

		await expect(deleteCloudEntry(fileEntry)).resolves.toBe(false);
		expect(mockCloudDeleteFile).not.toHaveBeenCalled();
	});

	test('deletes a confirmed file', async () => {
		mockShowConfirmMessageBox.mockReturnValue(true);

		await expect(deleteCloudEntry(fileEntry)).resolves.toBe(true);
		expect(mockShowConfirmMessageBox.mock.calls[0][0]).toContain('article.md');
		expect(mockCloudDeleteFile).toHaveBeenCalledWith('notes/article.md');
		expect(mockCloudDeleteFolder).not.toHaveBeenCalled();
	});

	test('deletes a confirmed folder', async () => {
		mockShowConfirmMessageBox.mockReturnValue(true);

		await expect(deleteCloudEntry(folderEntry)).resolves.toBe(true);
		expect(mockShowConfirmMessageBox.mock.calls[0][0]).toContain('notes');
		expect(mockCloudDeleteFolder).toHaveBeenCalledWith('notes/');
		expect(mockCloudDeleteFile).not.toHaveBeenCalled();
	});
});
