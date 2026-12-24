import SyncTargetRegistry from '../../SyncTargetRegistry';
import { createNTestNotes, setupDatabaseAndSynchronizer, switchClient } from '../../testing/test-utils';
import BaseItem from '../BaseItem';
import Folder from '../Folder';
import Note from '../Note';
import { ErrorCode } from '../../errors';
import Setting from '../Setting';
import settingValidations from './settingValidations';
import { join, resolve } from 'path';

describe('settingValidations', () => {
	beforeEach(async () => {
		await setupDatabaseAndSynchronizer(1);
		await switchClient(1);
	});

	test('sync disabled items should prevent switching sync targets unless ignored', async () => {
		const folder = await Folder.save({ title: 'Test' });
		const noteCount = 5;
		const testNotes = await createNTestNotes(noteCount, folder);
		const syncTargetId = SyncTargetRegistry.nameToId('memory');
		Setting.setValue('sync.target', syncTargetId);

		for (const testNote of testNotes) {
			await BaseItem.saveSyncDisabled(syncTargetId, testNote, 'Disabled reason');
		}

		const newSyncTargetId = SyncTargetRegistry.nameToId('dropbox');
		// Validation should fail with some error message.
		expect(await settingValidations(['sync.target'], { 'sync.target': newSyncTargetId })).not.toBe('');

		// Should pass after dismissing all warnings
		for (const testNote of testNotes) {
			await BaseItem.ignoreItemSyncWarning(syncTargetId, testNote);
		}
		expect(await settingValidations(['sync.target'], { 'sync.target': newSyncTargetId })).toBe('');
	});

	test('items held back from a plaintext upload should not prevent switching sync targets', async () => {
		const note = await Note.save({ title: 'Test' });
		const syncTargetId = SyncTargetRegistry.nameToId('memory');
		Setting.setValue('sync.target', syncTargetId);
		await BaseItem.saveSyncDisabled(syncTargetId, note, ErrorCode.PlaintextUploadNotConfirmed);

		const newSyncTargetId = SyncTargetRegistry.nameToId('dropbox');
		expect(await settingValidations(['sync.target'], { 'sync.target': newSyncTargetId })).toBe('');
	});

	test('should reject a local vault export path inside the vault', async () => {
		const vaultPath = resolve('test-vault');
		const exportPath = resolve('test-export');

		expect(await settingValidations(['localVault.path'], {
			'localVault.path': vaultPath,
			'localVault.exportPath': exportPath,
		})).toBe('');

		expect(await settingValidations(['localVault.path'], {
			'localVault.path': vaultPath,
			'localVault.exportPath': join(vaultPath, 'export'),
		})).not.toBe('');

		expect(await settingValidations(['localVault.exportPath'], {
			'localVault.path': exportPath,
			'localVault.exportPath': join(exportPath, 'vault'),
		})).not.toBe('');
	});
});
