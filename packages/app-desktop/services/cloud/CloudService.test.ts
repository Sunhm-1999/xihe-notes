import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { _ } from '@joplin/lib/locale';
import CloudService from './CloudService';

let mockCloudApi: {
	getBucket: jest.Mock;
	deleteObject: jest.Mock;
	deleteMultipleObject: jest.Mock;
};

jest.mock('cos-nodejs-sdk-v5', () => {
	return jest.fn().mockImplementation(() => mockCloudApi);
});

describe('CloudService', () => {
	let profileDir: string;

	beforeEach(() => {
		profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'joplin-cloud-service-'));
		fs.writeFileSync(path.join(profileDir, 'cloud-config.json'), JSON.stringify({
			secretId: 'secret-id',
			secretKey: 'secret-key',
			bucket: 'bucket-1250000000',
			region: 'ap-shanghai',
			prefix: 'joplin-notes/',
		}));

		mockCloudApi = {
			getBucket: jest.fn().mockResolvedValue({ Contents: [], IsTruncated: 'false' }),
			deleteObject: jest.fn(),
			deleteMultipleObject: jest.fn().mockResolvedValue({ Deleted: [], Error: [] }),
		};
	});

	afterEach(() => {
		fs.rmSync(profileDir, { recursive: true, force: true });
	});

	const createService = () => new CloudService(profileDir);

	test('deletes a file object below the configured prefix', async () => {
		await createService().deleteFile('/folder/article.md');

		expect(mockCloudApi.deleteObject).toHaveBeenCalledTimes(1);
		expect(mockCloudApi.deleteObject).toHaveBeenCalledWith({
			Bucket: 'bucket-1250000000',
			Region: 'ap-shanghai',
			Key: 'joplin-notes/folder/article.md',
		});
	});

	test.each(['', '/', 'folder/'])('rejects invalid file key "%s"', async key => {
		await expect(createService().deleteFile(key)).rejects.toThrow('Invalid cloud file key');
		expect(mockCloudApi.deleteObject).not.toHaveBeenCalled();
	});

	test('recursively deletes a folder across listing pages', async () => {
		mockCloudApi.getBucket
			.mockResolvedValueOnce({
				Contents: [
					{ Key: 'joplin-notes/articles/' },
					{ Key: 'joplin-notes/articles/a.md' },
					{ Key: 'joplin-notes/articles/deep/b.md' },
					{ Key: 'joplin-notes/articles-backup/c.md' },
				],
				IsTruncated: 'true',
				NextMarker: 'page-2',
			})
			.mockResolvedValueOnce({
				Contents: [{ Key: 'joplin-notes/articles/deep/c.md' }],
				IsTruncated: 'false',
			});

		await createService().deleteFolder('articles/');

		expect(mockCloudApi.getBucket).toHaveBeenCalledTimes(2);
		expect(mockCloudApi.getBucket.mock.calls[0][0]).toMatchObject({
			Bucket: 'bucket-1250000000',
			Region: 'ap-shanghai',
			Prefix: 'joplin-notes/articles/',
			MaxKeys: 1000,
		});
		expect(mockCloudApi.getBucket.mock.calls[1][0].Marker).toBe('page-2');
		expect(mockCloudApi.deleteMultipleObject).toHaveBeenCalledTimes(1);
		expect(mockCloudApi.deleteMultipleObject).toHaveBeenCalledWith({
			Bucket: 'bucket-1250000000',
			Region: 'ap-shanghai',
			Objects: [
				{ Key: 'joplin-notes/articles/' },
				{ Key: 'joplin-notes/articles/a.md' },
				{ Key: 'joplin-notes/articles/deep/b.md' },
				{ Key: 'joplin-notes/articles/deep/c.md' },
			],
			Quiet: true,
		});
	});

	test('deletes more than 1000 objects in batches', async () => {
		const keys = Array.from({ length: 1001 }, (_, index) => `joplin-notes/articles/${index}.md`);
		mockCloudApi.getBucket.mockResolvedValue({
			Contents: keys.map(Key => ({ Key })),
			IsTruncated: 'false',
		});

		await createService().deleteFolder('articles');

		expect(mockCloudApi.deleteMultipleObject).toHaveBeenCalledTimes(2);
		expect(mockCloudApi.deleteMultipleObject.mock.calls[0][0].Objects).toHaveLength(1000);
		expect(mockCloudApi.deleteMultipleObject.mock.calls[1][0].Objects).toEqual([{ Key: keys[1000] }]);
	});

	test.each(['', '/'])('refuses to delete the cloud root "%s"', async prefix => {
		await expect(createService().deleteFolder(prefix)).rejects.toThrow('Invalid cloud folder key');
		expect(mockCloudApi.getBucket).not.toHaveBeenCalled();
		expect(mockCloudApi.deleteMultipleObject).not.toHaveBeenCalled();
	});

	test('skips the batch request when the folder has no objects', async () => {
		await createService().deleteFolder('empty/');

		expect(mockCloudApi.deleteMultipleObject).not.toHaveBeenCalled();
	});

	test('reports objects that could not be deleted', async () => {
		mockCloudApi.getBucket.mockResolvedValue({
			Contents: [{ Key: 'joplin-notes/articles/a.md' }],
			IsTruncated: 'false',
		});
		mockCloudApi.deleteMultipleObject.mockResolvedValue({
			Deleted: [],
			Error: [{ Key: 'joplin-notes/articles/a.md', Code: 'AccessDenied', Message: 'Access denied' }],
		});

		await expect(createService().deleteFolder('articles/')).rejects.toThrow('Access denied');
	});

	test('reports an incomplete cloud configuration', () => {
		fs.writeFileSync(path.join(profileDir, 'cloud-config.json'), JSON.stringify({}));
		expect(() => createService()).toThrow(_('Cloud storage configuration is incomplete. Open Settings > Cloud drive to configure it.'));
	});
});
