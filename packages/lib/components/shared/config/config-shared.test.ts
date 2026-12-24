import Setting, { AppType } from '../../../models/Setting';
import { setupDatabaseAndSynchronizer, switchClient } from '../../../testing/test-utils';
import { settingsSections } from './config-shared';

describe('config-shared', () => {
	beforeEach(async () => {
		await setupDatabaseAndSynchronizer(1);
		await switchClient(1);
	});

	test.each([
		[AppType.Desktop, false],
		[AppType.Mobile, false],
		[AppType.Desktop, true],
		[AppType.Mobile, true],
	])('should only show the note lock section when the feature flag is on (%s, flag on: %s)', (device, flag) => {
		Setting.setValue('featureFlag.noteLock', flag);
		const sections = settingsSections({ device, settings: Setting.toPlainObject() });
		expect(sections.some(section => section.name === 'noteLock')).toBe(flag);
	});

	test('should hide the synchronisation section on desktop', () => {
		const desktopSections = settingsSections({ device: AppType.Desktop, settings: Setting.toPlainObject() });
		expect(desktopSections.some(section => section.name === 'sync')).toBe(false);

		const mobileSections = settingsSections({ device: AppType.Mobile, settings: Setting.toPlainObject() });
		expect(mobileSections.some(section => section.name === 'sync')).toBe(true);
	});

	test('should only include supported sections in desktop settings', () => {
		const desktopSections = settingsSections({ device: AppType.Desktop, settings: Setting.toPlainObject() });
		const sectionNames = desktopSections.map(section => section.name);

		for (const name of ['general', 'localVault', 'application', 'appearance', 'cloudDrive', 'encryption', 'editor', 'note', 'revisionService']) {
			expect(sectionNames).toContain(name);
		}
		for (const name of ['ai', 'ai.tools', 'mcp', 'plugins', 'markdownPlugins', 'keymap']) {
			expect(sectionNames).not.toContain(name);
		}

		const localVault = desktopSections.find(section => section.name === 'localVault');
		expect(localVault.metadatas.map(md => md.key)).toEqual(['localVault.path', 'localVault.exportPath']);
	});
});
