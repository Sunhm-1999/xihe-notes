import { setupDatabaseAndSynchronizer, switchClient } from './testing/test-utils';
import WelcomeUtils, { WelcomeAssetPlatform } from './WelcomeUtils';
import Folder from './models/Folder';
import { FolderIconType } from './services/database/types';
import Note from './models/Note';

describe('WelcomeUtils', () => {

	beforeEach(async () => {
		await setupDatabaseAndSynchronizer(1);
		await switchClient(1);
	});

	it('should create welcome items with waving hand emoji icon for the folder', async () => {
		const result = await WelcomeUtils.createWelcomeItems('en_GB', WelcomeAssetPlatform.Desktop);

		expect(result.defaultFolderId).toBeTruthy();

		const folder = await Folder.load(result.defaultFolderId);
		expect(folder).toBeTruthy();

		const icon = Folder.unserializeIcon(folder.icon);
		expect(icon.type).toBe(FolderIconType.Emoji);
		expect(icon.emoji).toBe('👋');
	});


	it('should create Chinese welcome notes when the locale is zh_CN', async () => {
		const result = await WelcomeUtils.createWelcomeItems('zh_CN', WelcomeAssetPlatform.Desktop);
		const notes = await Note.previews(result.defaultFolderId);
		expect(notes.map(note => note.title)).toContain('1. 欢迎使用 Dewquill');

		const welcomeNote = (await Note.all()).find(note => note.title === '1. 欢迎使用 Dewquill');
		expect(welcomeNote.body).toContain('本地优先');
	});
});
