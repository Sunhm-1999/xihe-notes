import ResourceEditWatcher from '@joplin/lib/services/ResourceEditWatcher/index';
import CommandService from '@joplin/lib/services/CommandService';
import KeymapService from '@joplin/lib/services/KeymapService';
import PluginService, { PluginSettings } from '@joplin/lib/services/plugins/PluginService';
import resourceEditWatcherReducer, { defaultState as resourceEditWatcherDefaultState } from '@joplin/lib/services/ResourceEditWatcher/reducer';
import PluginRunner from './services/plugins/PluginRunner';
import PlatformImplementation from './services/plugins/PlatformImplementation';
import type ShimType from '@joplin/lib/shim';
const shim: typeof ShimType = require('@joplin/lib/shim').default;
import AlarmService from '@joplin/lib/services/AlarmService';
import AlarmServiceDriverNode from '@joplin/lib/services/AlarmServiceDriverNode';
import { TargetType } from '@joplin/utils/Logger';
import Setting from '@joplin/lib/models/Setting';
import BaseApplication, { StartOptions } from '@joplin/lib/BaseApplication';
import DebugService from '@joplin/lib/debug/DebugService';
import { _, setLocale, defaultLocale } from '@joplin/lib/locale';
import bridge from './services/bridge';
import menuCommandNames from './gui/menuCommandNames';
import ResourceService from '@joplin/lib/services/ResourceService';
import ExternalEditWatcher from '@joplin/lib/services/ExternalEditWatcher';
import appReducer, { createAppDefaultState } from './app.reducer';
import Folder from '@joplin/lib/models/Folder';
import Tag from '@joplin/lib/models/Tag';
import { reg } from '@joplin/lib/registry';
const packageInfo: PackageInfo = require('./packageInfo.js');
import DecryptionWorker from '@joplin/lib/services/DecryptionWorker';
import { ipcRenderer } from 'electron';
const Menu = bridge().Menu;
import PluginManager from '@joplin/lib/services/PluginManager';
import RevisionService from '@joplin/lib/services/RevisionService';
import MigrationService from '@joplin/lib/services/MigrationService';
import { loadCustomCss } from '@joplin/lib/CssUtils';
import { homedir } from 'os';
import getDefaultPluginsInfo from '@joplin/lib/services/plugins/defaultPlugins/desktopDefaultPluginsInfo';
const electronContextMenu = require('./services/electron-context-menu');
// import  populateDatabase from '@joplin/lib/services/debug/populateDatabase';


// Commands that are not tied to any particular component.
// The runtime for these commands can be loaded when the app starts.

import PerFolderSortOrderService from '@joplin/lib/services/sortOrder/PerFolderSortOrderService';
import { AppState } from './app.reducer';
import syncDebugLog from '@joplin/lib/services/synchronizer/syncDebugLog';
import eventManager, { EventName } from '@joplin/lib/eventManager';
import LocalVaultService from '@joplin/lib/services/localVault/LocalVaultService';
import getTrashFolderId from '@joplin/lib/services/trash/getTrashFolderId';
import path = require('path');
import { afterDefaultPluginsLoaded, loadAndRunDefaultPlugins } from '@joplin/lib/services/plugins/defaultPlugins/defaultPluginsUtils';
import userFetcher, { initializeUserFetcher } from '@joplin/lib/utils/userFetcher';
import { parseNotesParent } from '@joplin/lib/reducer';
import SearchEngine from '@joplin/lib/services/search/SearchEngine';
import { PackageInfo } from '@joplin/lib/versionInfo';
import { CustomContentProtocolHandler } from './utils/customProtocols/handleCustomProtocols';
import { refreshFolders } from '@joplin/lib/folders-screen-utils';
import initializeCommandService from './utils/initializeCommandService';
import PerformanceLogger from '@joplin/lib/PerformanceLogger';
import Note from '@joplin/lib/models/Note';
import Resource from '@joplin/lib/models/Resource';
import AiService from '@joplin/lib/services/ai/AiService';
import LocalEmbeddingProvider from '@joplin/lib/services/ai/LocalEmbeddingProvider';
import { installAiStatusBridge, AiStatusStore } from './services/aiStatusBridge';

const perfLogger = PerformanceLogger.create();

const pluginClasses = [
	require('./plugins/GotoAnything').default,
];

const appDefaultState = createAppDefaultState(resourceEditWatcherDefaultState);

type StartupTask = { label: string; task: ()=> void|Promise<void> };

class Application extends BaseApplication {

	private checkAllPluginStartedIID_: ReturnType<typeof setInterval> = null;
	private initPluginServiceDone_ = false;
	private protocolHandler_: CustomContentProtocolHandler;

	public constructor() {
		super();

		this.bridge_nativeThemeUpdated = this.bridge_nativeThemeUpdated.bind(this);
	}

	public hasGui() {
		return true;
	}

	// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Redux actions are heterogeneous; typing would require an action-type union and base class signature change
	public reducer(state: AppState = appDefaultState, action: any) {
		let newState = appReducer(state, action);
		newState = resourceEditWatcherReducer(newState, action);
		newState = super.reducer(newState, action) as AppState;
		return newState;
	}

	public toggleDevTools(visible: boolean) {
		if (visible) {
			bridge().openDevTools();
		} else {
			bridge().closeDevTools();
		}
	}

	private updateLanguage() {
		// The desktop app is Chinese-only, including profiles saved with another locale.
		const locale = defaultLocale();
		setLocale(locale);
		// The bridge runs within the main process, with its own instance of locale.js
		// so it needs to be set too here.
		bridge().setLocale(locale);

		const htmlContainer = document.querySelector('html');
		// HTML expects the lang attribute to be in BCP47 format, with a dash rather than
		// an underscore:
		const htmlLang = locale.replace(/_/g, '-');
		htmlContainer.setAttribute('lang', htmlLang);
	}

	// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Redux middleware signature; matches the base class which takes heterogeneous action types
	protected async generalMiddleware(store: any, next: any, action: any) {
		if (action.type === 'SETTING_UPDATE_ONE' && action.key === 'locale' || action.type === 'SETTING_UPDATE_ALL') {
			this.updateLanguage();
		}

		if (action.type === 'SETTING_UPDATE_ONE' && action.key === 'renderer.fileUrls' || action.type === 'SETTING_UPDATE_ALL') {
			bridge().electronApp().getContentProtocolHandler().setMediaAccessEnabled(
				Setting.value('renderer.fileUrls'),
			);
		}

		if (action.type === 'SETTING_UPDATE_ONE' && action.key === 'showTrayIcon' || action.type === 'SETTING_UPDATE_ALL') {
			this.updateTray();
		}

		if (action.type === 'SETTING_UPDATE_ONE' && action.key === 'windowContentZoomFactor' || action.type === 'SETTING_UPDATE_ALL') {
			bridge().setZoomFactor(Setting.value('windowContentZoomFactor') / 100);
		}

		if (action.type === 'SETTING_UPDATE_ONE' && action.key === 'linking.extraAllowedExtensions' || action.type === 'SETTING_UPDATE_ALL') {
			bridge().extraAllowedOpenExtensions = Setting.value('linking.extraAllowedExtensions');
		}

		if ((action.type === 'SETTING_UPDATE_ONE' && action.key === 'globalHotkey') || action.type === 'SETTING_UPDATE_ALL') {
			bridge().updateGlobalHotkey(Setting.value('globalHotkey'));
		}

		if (['EVENT_NOTE_ALARM_FIELD_CHANGE', 'NOTE_DELETE'].indexOf(action.type) >= 0) {
			await AlarmService.updateNoteNotification(action.id, action.type === 'NOTE_DELETE');
		}

		const result = await super.generalMiddleware(store, next, action);
		const newState = store.getState();

		if (['NOTE_VISIBLE_PANES_TOGGLE', 'NOTE_VISIBLE_PANES_SET'].indexOf(action.type) >= 0) {
			Setting.setValue('noteVisiblePanes', newState.noteVisiblePanes);
		}

		if (['NOTE_DEVTOOLS_TOGGLE', 'NOTE_DEVTOOLS_SET'].indexOf(action.type) >= 0) {
			this.toggleDevTools(newState.devToolsVisible);
		}

		if (action.type === 'FOLDER_AND_NOTE_SELECT') {
			await Folder.expandTree(newState.folders, action.folderId);
			// Notes are displayed in the folder tree, so expand the folder containing the selected note.
			this.dispatch({
				type: 'FOLDER_SET_COLLAPSED',
				id: action.folderId,
				collapsed: false,
			});
		}

		if (this.hasGui() && ((action.type === 'SETTING_UPDATE_ONE' && ['themeAutoDetect', 'theme', 'preferredLightTheme', 'preferredDarkTheme'].includes(action.key)) || action.type === 'SETTING_UPDATE_ALL')) {
			this.handleThemeAutoDetect();
		}

		if (action.type === 'PLUGIN_ADD') {
			const plugin = PluginService.instance().pluginById(action.plugin.id);
			this.protocolHandler_.allowReadAccessToDirectory(plugin.baseDir);
			this.protocolHandler_.allowReadAccessToDirectory(plugin.dataDir);
		}

		return result;
	}

	public handleThemeAutoDetect() {
		if (!Setting.value('themeAutoDetect')) return;

		if (bridge().shouldUseDarkColors()) {
			Setting.setValue('theme', Setting.value('preferredDarkTheme'));
		} else {
			Setting.setValue('theme', Setting.value('preferredLightTheme'));
		}
	}

	private bridge_nativeThemeUpdated() {
		this.handleThemeAutoDetect();
	}

	public updateTray() {
		const app = bridge().electronApp();

		if (app.trayShown() === Setting.value('showTrayIcon')) return;

		if (!Setting.value('showTrayIcon')) {
			app.destroyTray();
		} else {
			const contextMenu = Menu.buildFromTemplate([
				{ label: _('Open %s', app.electronApp().name), click: () => { app.mainWindow().show(); } },
				{ type: 'separator' },
				{ label: _('Quit'), click: () => {
					app.quitWithSyncCheck(
						(action: { type: string; [key: string]: unknown }) => this.store().dispatch(action),
						this.store().getState().syncPending,
					);
				} },
			]);
			app.createTray(contextMenu);
		}
	}

	public setupContextMenu() {
		electronContextMenu({
			shouldShowMenu: (_event: unknown, params: { isEditable: boolean; inputFieldType: string }) => {
				// params.inputFieldType === 'none' when right-clicking the text editor. This is a bit of a hack to detect it because in this
				// case we don't want to use the built-in context menu but a custom one.
				return params.isEditable && params.inputFieldType !== 'none';
			},

			// eslint-disable-next-line @typescript-eslint/no-explicit-any -- electron-context-menu's actions/props don't have public types in this version
			menu: (actions: any) => {
				return [
					actions.cut(),
					actions.copy(),
					actions.paste(),
				];
			},
		});
	}

	private async initPluginService() {
		if (this.initPluginServiceDone_) return;
		this.initPluginServiceDone_ = true;

		const service = PluginService.instance();

		const pluginRunner = new PluginRunner();
		service.initialize(packageInfo.version, PlatformImplementation.instance(), pluginRunner, this.store());
		service.isSafeMode = Setting.value('isSafeMode');

		let pluginSettings = service.unserializePluginSettings(Setting.value('plugins.states'));
		{
			// Users can add and remove plugins from the config screen at any
			// time, however we only effectively uninstall the plugin the next
			// time the app is started. What plugin should be uninstalled is
			// stored in the settings.
			pluginSettings = service.clearUpdateState(await service.uninstallPlugins(pluginSettings));
			Setting.setValue('plugins.states', pluginSettings);
		}

		// As of Joplin 3.5.7, the ABC rendering is part of the app so we automatically disable the plugin
		if (pluginSettings['org.joplinapp.plugins.AbcSheetMusic']) {
			pluginSettings = {
				...pluginSettings,
				['org.joplinapp.plugins.AbcSheetMusic']: {
					enabled: false,
					deleted: false,
					hasBeenUpdated: false,
				},
			};
		}

		try {
			if (await shim.fsDriver().exists(Setting.value('pluginDir'))) {
				await service.loadAndRunPlugins(Setting.value('pluginDir'), pluginSettings);
			}
		} catch (error) {
			this.logger().error(`There was an error loading plugins from ${Setting.value('pluginDir')}:`, error);
		}

		try {
			await service.loadAndRunDevPlugins(pluginSettings);
		} catch (error) {
			this.logger().error(`There was an error loading plugins from ${Setting.value('plugins.devPluginPaths')}:`, error);
		}

		// Load default plugins after loading other plugins -- this allows users
		// to override built-in plugins with development versions with the same
		// ID.
		const defaultPluginsDir = path.join(bridge().buildDir(), 'defaultPlugins');
		try {
			pluginSettings = await loadAndRunDefaultPlugins(service, defaultPluginsDir, getDefaultPluginsInfo(), pluginSettings);
		} catch (error) {
			this.logger().error(`There was an error loading plugins from ${defaultPluginsDir}:`, error);
		}

		{
			// Users can potentially delete files from /plugins or even delete
			// the complete folder. When that happens, we still have the plugin
			// info in the state, which can cause various issues, so to sort it
			// out we remove from the state any plugin that has *not* been loaded
			// above (meaning the file was missing).
			// https://github.com/laurent22/joplin/issues/5253
			const oldSettings = pluginSettings;
			const newSettings: PluginSettings = {};
			for (const pluginId of Object.keys(oldSettings)) {
				if (!service.pluginIds.includes(pluginId)) {
					this.logger().warn('Found a plugin in the state that has not been loaded, which means the plugin might have been deleted outside Dewquill - removing it from the state:', pluginId);
					continue;
				}
				newSettings[pluginId] = oldSettings[pluginId];
			}
			Setting.setValue('plugins.states', newSettings);
			pluginSettings = newSettings;
		}

		this.checkAllPluginStartedIID_ = setInterval(() => {
			if (service.allPluginsStarted) {
				clearInterval(this.checkAllPluginStartedIID_);
				this.dispatch({
					type: 'STARTUP_PLUGINS_LOADED',
					value: true,
				});

				// Sends an event to the main process -- this is used by the Playwright
				// tests to wait for plugins to load.
				ipcRenderer.send('startup-plugins-loaded');

				void afterDefaultPluginsLoaded(service.plugins, getDefaultPluginsInfo(), pluginSettings);
			}
		}, 500);
	}

	private async setupCustomCss() {
		const chromeCssPath = Setting.customCssFilePath(Setting.customCssFilenames.JOPLIN_APP);
		if (await shim.fsDriver().exists(chromeCssPath)) {
			this.store().dispatch({
				// Main window custom CSS
				type: 'CUSTOM_CHROME_CSS_ADD',
				filePath: chromeCssPath,
			});
		}

		this.store().dispatch({
			// Markdown preview pane
			type: 'CUSTOM_VIEWER_CSS_APPEND',
			css: await loadCustomCss(Setting.customCssFilePath(Setting.customCssFilenames.RENDERED_MARKDOWN)),
		});
	}

	private async setupIntegrationTestUtils() {
		// Events used by Playwright tests to quickly change the value of a setting.
		ipcRenderer.on('testing--setSetting', (_event, key, value) => {
			this.logger().info('Updating setting using testing API: %s = %s', key, JSON.stringify(value));
			Setting.setValue(key, value);
		});
	}

	private buildStartupTasks_() {
		const tasks: StartupTask[] = [];
		const addTask = (label: string, task: StartupTask['task']) => {
			tasks.push({ label, task });
		};

		addTask('app/set up extra debug logging', () => {
			reg.logger().info('app.start: doing regular boot');
			const dir: string = Setting.value('profileDir');

			syncDebugLog.enabled = false;

			if (dir.endsWith('dev-desktop-2')) {
				syncDebugLog.addTarget(TargetType.File, {
					path: `${homedir()}/synclog.txt`,
				});
				syncDebugLog.enabled = true;
				syncDebugLog.info(`Profile dir: ${dir}`);
			}
		});

		addTask('app/set up registry', () => {
			reg.setDispatch(this.dispatch.bind(this));
			reg.setShowErrorMessageBoxHandler((message: string) => { bridge().showErrorMessageBox(message); });
		});

		addTask('app/set up AlarmService', () => {
			AlarmService.setDriver(new AlarmServiceDriverNode({ appName: packageInfo.build.appId }));
			AlarmService.setLogger(reg.logger());
		});

		if (Setting.value('flagOpenDevTools')) {
			addTask('app/openDevTools', () => {
				bridge().openDevTools();
			});
		}

		addTask('app/set up custom protocol handler', async () => {
			this.protocolHandler_ = bridge().electronApp().getContentProtocolHandler();
			this.protocolHandler_.allowReadAccessToDirectory(__dirname); // App bundle directory
			this.protocolHandler_.allowReadAccessToDirectory(Setting.value('cacheDir'));
			this.protocolHandler_.allowReadAccessToDirectory(Setting.value('resourceDir'));
		});
		// this.protocolHandler_.allowReadAccessTo(Setting.value('tempDir'));
		// For now, this doesn't seem necessary:
		//  this.protocolHandler_.allowReadAccessTo(Setting.value('profileDir'));
		// If it is needed, note that they decrease the security of the protcol
		// handler, and, as such, it may make sense to also limit permissions of
		// allowed pages with a Content Security Policy.

		addTask('app/initialize PluginManager, redux, CommandService, and KeymapService', async () => {
			PluginManager.instance().dispatch_ = this.dispatch.bind(this);
			PluginManager.instance().setLogger(reg.logger());
			PluginManager.instance().register(pluginClasses);

			this.initRedux();

			// BaseApplication.store() is typed against the shared State; the
			// runtime store carries AppState. The bridge only needs dispatch and
			// getState, so narrow through unknown.
			installAiStatusBridge(this.store() as unknown as AiStatusStore);

			initializeCommandService(this.store(), Setting.value('env') === 'dev');

			const keymapService = KeymapService.instance();
			// We only add the commands that appear in the menu because only
			// those can have a shortcut associated with them.
			keymapService.initialize(menuCommandNames());

			try {
				await keymapService.loadCustomKeymap(`${Setting.value('profileDir')}/keymap-desktop.json`);
			} catch (error) {
				reg.logger().error(error);
			}
		});

		addTask('app/initialize PerFolderSortOrderService', () => {
			PerFolderSortOrderService.initialize();
		});

		addTask('app/dispatch initial settings', () => {
			// Since the settings need to be loaded before the store is
			// created, it will never receive the SETTING_UPDATE_ALL even,
			// which mean state.settings will not be initialised. So we
			// manually call dispatchUpdateAll() to force an update.
			Setting.dispatchUpdateAll();
		});

		addTask('app/create local folders', async () => {
			const folders = [Setting.value('localVault.path'), Setting.value('localVault.exportPath')];
			for (const folder of folders) {
				if (!folder) continue;
				try {
					await shim.fsDriver().mkdir(folder);
				} catch (error) {
					this.logger().warn(`Could not create local folder "${folder}":`, error);
				}
			}
		});

		addTask('app/initialize local vault', async () => {
			await LocalVaultService.instance().initialize();
		});

		addTask('app/prepare notes root', async () => {
			const rootFolderId = await LocalVaultService.instance().prepareNotesRoot();
			if (rootFolderId) {
				this.dispatch({
					type: 'ROOT_FOLDER_SET',
					id: rootFolderId,
				});
			}
		});

		addTask('app/update folders and tags', async () => {
			await refreshFolders((action) => this.dispatch(action), '');

			const tags = await Tag.allWithNotes();
			this.dispatch({
				type: 'TAG_UPDATE_ALL',
				items: tags,
			});
		});

		addTask('app/set up custom CSS', async () => {
			await this.setupCustomCss();
		});

		// const masterKeys = await MasterKey.all();

		// this.dispatch({
		// 	type: 'MASTERKEY_UPDATE_ALL',
		// 	items: masterKeys,
		// });

		addTask('app/send initial selection to redux', async () => {
			const getNotesParent = async () => {
				let notesParent = parseNotesParent(Setting.value('notesParent'), Setting.value('activeFolderId'));
				if (notesParent.type === 'Tag' && !(await Tag.load(notesParent.selectedItemId))) {
					notesParent = {
						type: 'Folder',
						selectedItemId: Setting.value('activeFolderId'),
					};
				}
				if (notesParent.type === 'Folder') {
					const selectedFolder = notesParent.selectedItemId ? await Folder.load(notesParent.selectedItemId) : null;
					if (!selectedFolder || selectedFolder.deleted_time) {
						const rootFolderId = await LocalVaultService.instance().getRootFolderId();
						if (rootFolderId) {
							notesParent = {
								type: 'Folder',
								selectedItemId: rootFolderId,
							};
						}
					}
				}
				return notesParent;
			};

			const notesParent = await getNotesParent();
			if (notesParent.type === 'SmartFilter') {
				this.store().dispatch({
					type: 'SMART_FILTER_SELECT',
					id: notesParent.selectedItemId,
				});
			} else if (notesParent.type === 'Tag') {
				this.store().dispatch({
					type: 'TAG_SELECT',
					id: notesParent.selectedItemId,
				});
			} else {
				this.store().dispatch({
					type: 'FOLDER_SELECT',
					id: notesParent.selectedItemId,
				});
			}

			const collapsedFolderIds = Setting.value('collapsedFolderIds').slice();
			// Older profiles saved the previous empty default. Apply the new Trash
			// default once without overriding folder choices made after this upgrade.
			if (!Setting.value('sidebarCollapseDefaultsApplied')) {
				if (!collapsedFolderIds.includes(getTrashFolderId())) collapsedFolderIds.push(getTrashFolderId());
				Setting.setValue('collapsedFolderIds', collapsedFolderIds);
				Setting.setValue('sidebarCollapseDefaultsApplied', true);
			}

			this.store().dispatch({
				type: 'FOLDER_SET_COLLAPSED_ALL',
				ids: collapsedFolderIds,
			});

			this.store().dispatch({
				type: 'NOTE_DEVTOOLS_SET',
				value: Setting.value('flagOpenDevTools'),
			});
		});

		addTask('app/initializeUserFetcher', async () => {
			initializeUserFetcher();
			shim.setInterval(() => { void userFetcher(); }, 1000 * 60 * 60);
		});

		addTask('app/updateTray', () => this.updateTray());

		addTask('app/set main window state', () => {
			if (Setting.value('startMinimized') && Setting.value('showTrayIcon')) {
				bridge().mainWindow().hide();
			} else {
				bridge().mainWindow().show();
			}
		});

		addTask('app/start maintenance tasks', () => {
			shim.setTimeout(() => {
				void AlarmService.garbageCollect();
			}, 1000 * 60 * 60);
			ResourceService.runInBackground();

			void AlarmService.updateAllNotifications();
			void DecryptionWorker.instance().scheduleStart();
			RevisionService.instance().runInBackground();

			this.startRotatingLogMaintenance(Setting.value('profileDir'));
		});

		addTask('app/set up external edit watchers', () => {
			ExternalEditWatcher.instance().setLogger(reg.logger());
			ExternalEditWatcher.instance().initialize(bridge, this.store().dispatch);

			ResourceEditWatcher.instance().initialize(
				reg.logger(),
				// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Redux action — heterogeneous; tightening would require a typed action union shared with the store
				(action: any) => { this.store().dispatch(action); },
				(path: string) => bridge().openItem(path),
				() => this.store().getState().windowId,
			);

			// Forwards the local event to the global event manager, so that it can
			// be picked up by the plugin manager.
			ResourceEditWatcher.instance().on('resourceChange', (event: { id: string }) => {
				eventManager.emit(EventName.ResourceChange, event);
			});
		});

		// Make it available to the console window - useful to call revisionService.collectRevisions()
		if (Setting.value('env') === 'dev') {
			addTask('app/add debug variables', () => {
				(window as unknown as Record<string, unknown>).joplin = {
					revisionService: RevisionService.instance(),
					migrationService: MigrationService.instance(),
					decryptionWorker: DecryptionWorker.instance(),
					commandService: CommandService.instance(),
					pluginService: PluginService.instance(),
					bridge: bridge(),
					debug: new DebugService(reg.db()),
					resourceService: ResourceService.instance(),
					searchEngine: SearchEngine.instance(),
					shim,
					Note,
					Folder,
					Resource,
					Setting,
				};
			});
		}

		addTask('app/listen for main process events', () => {
			bridge().addEventListener('nativeThemeUpdated', this.bridge_nativeThemeUpdated);
			bridge().setOnAllowedExtensionsChangeListener((newExtensions) => {
				Setting.setValue('linking.extraAllowedExtensions', newExtensions);
			});

			ipcRenderer.on('window-focused', (_event, newWindowId) => {
				const state = this.store().getState() as AppState;
				const currentWindowId = state.windowId;
				if (newWindowId !== currentWindowId && newWindowId in state.backgroundWindows) {
					this.dispatch({
						type: 'WINDOW_FOCUS',
						windowId: newWindowId,
						lastWindowId: currentWindowId,
					});
				}
			});

			ipcRenderer.on('secondary-window-closing', (_event, windowId: string) => {
				const state = this.store().getState() as AppState;
				if (state.cloudFilePreviews.some(preview => preview.windowId === windowId)) {
					this.dispatch({ type: 'CLOUD_FILE_PREVIEW_CLOSE', windowId });
				} else {
					this.dispatch({ type: 'WINDOW_CLOSE', windowId });
				}
			});
		});

		addTask('app/initPluginService', () => this.initPluginService());

		addTask('app/setupContextMenu', () => {
			this.setupContextMenu();
		});

		addTask('app/listen for resource events', () => {
			eventManager.on(EventName.NoteResourceIndexed, async () => {
				SearchEngine.instance().scheduleSyncTables();
			});
		});

		addTask('app/listen for note lock session events', () => {
			eventManager.on(EventName.NoteLockSessionChange, (event) => {
				this.dispatch({
					type: 'SET_NOTE_LOCK_SESSION_UNLOCKED',
					value: event.unlocked,
				});
			});
		});

		return tasks;
	}

	// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Matches the base class signature (BaseApplication.start returns Promise<any>)
	public async start(argv: string[], startOptions: StartOptions = null): Promise<any> {
		const startupTask = perfLogger.taskStart('app/start');

		// If running inside a package, the command line, instead of being "node.exe <path> <flags>" is "joplin.exe <flags>" so
		// insert an extra argument so that they can be processed in a consistent way everywhere.
		if (!bridge().electronIsDev()) argv.splice(1, 0, '.');


		argv = await super.start(argv, startOptions);

		await this.setupIntegrationTestUtils();


		// Install the local embedding provider before applySettingsSideEffects()
		// — applyEmbeddingIndexerState() consults AiService for an active
		// provider, so the indexer will silently sit idle if we wire it up after.
		// Only install when ONNX is actually available; otherwise embeddings
		// remain unavailable and the indexer stays off.
		if (shim.onnxRuntime()) {
			AiService.instance().setEmbeddingProvider(new LocalEmbeddingProvider());
		}

		await this.applySettingsSideEffects();

		const startupTasks = this.buildStartupTasks_();
		for (const task of startupTasks) {
			await perfLogger.track(task.label, async () => task.task());
		}


		// setTimeout(() => {
		// 	void populateDatabase(reg.db(), {
		// 		clearDatabase: true,
		// 		folderCount: 200,
		// 		noteCount: 3000,
		// 		tagCount: 2000,
		// 		tagsPerNote: 10,
		// 		rootFolderCount: 20,
		// 		subFolderDepth: 3,
		// 	});
		// }, 5000);

		// setTimeout(() => {
		// 	console.info(CommandService.instance().commandsToMarkdownTable(this.store().getState()));
		// }, 2000);

		// setTimeout(() => {
		// 	this.dispatch({
		// 		type: 'NAV_GO',
		// 		routeName: 'Config',
		// 		props: {
		// 			defaultSection: 'encryption',
		// 		},
		// 	});
		// }, 2000);

		// setTimeout(() => {
		// 	this.dispatch({
		// 		type: 'DIALOG_OPEN',
		// 		name: 'editFolder',
		// 	});
		// }, 3000);

		// setTimeout(() => {
		// 	this.dispatch({
		// 		type: 'NAV_GO',
		// 		routeName: 'Config',
		// 		props: {
		// 			defaultSection: 'plugins',
		// 		},
		// 	});
		// }, 2000);

		// await runIntegrationTests();

		// Used by tests
		ipcRenderer.send('startup-finished');

		startupTask.onEnd();
		return null;
	}

}

let application_: Application = null;

function app() {
	if (!application_) application_ = new Application();
	return application_;
}

export default app;
