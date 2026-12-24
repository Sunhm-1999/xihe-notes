import * as React from 'react';
import { Dispatch } from 'redux';
import app from '../app';
import { AppState, AppStateDialog } from '../app.reducer';
import MainScreen from './MainScreen';
import ConfigScreen from './ConfigScreen/ConfigScreen';
import ErrorBoundary from './ErrorBoundary';
import { themeStyle } from '@joplin/lib/theme';
import MenuBar from './MenuBar';
import { _ } from '@joplin/lib/locale';
import { createRoot } from 'react-dom/client';
import { connect, Provider } from 'react-redux';
import Setting from '@joplin/lib/models/Setting';
import StyleSheetContainer from './StyleSheets/StyleSheetContainer';
import ImportScreen from './ImportScreen';
import ResourceScreen from './ResourceScreen';
import ProfileEditor from './ProfileEditor';
import Navigator from './Navigator';
import WelcomeUtils from '@joplin/lib/WelcomeUtils';
import InteropService from '@joplin/lib/services/interop/InteropService';
import WindowCommandsAndDialogs from './WindowCommandsAndDialogs/WindowCommandsAndDialogs';
import { defaultWindowId, stateUtils, WindowState } from '@joplin/lib/reducer';
import EditorWindow from './NoteEditor/EditorWindow';
import CloudFilePreviewWindow from './CloudFilePreview/CloudFilePreviewWindow';
import PopupNotificationProvider from './PopupNotification/PopupNotificationProvider';
import { ThemeProvider, StyleSheetManager, createGlobalStyle } from 'styled-components';

interface Props {
	themeId: number;
	appState: string;
	profileConfigCurrentProfileId: string;
	dispatch: Dispatch;
	zoomFactor: number;
	dialogs: AppStateDialog[];
	secondaryWindowStates: WindowState[];
	cloudFilePreviews: AppState['cloudFilePreviews'];
}

const GlobalStyle = createGlobalStyle`
	* {
		box-sizing: border-box;
	}
`;

const navigatorStyle = { width: '100vw', height: '100vh' };

async function initialize() {
	// Split view has been removed, so legacy layouts start in edit mode.
	const savedPanes = Setting.value('noteVisiblePanes');
	const noteVisiblePanes = savedPanes.length === 1 ? savedPanes : ['editor'];

	store.dispatch({
		type: 'EDITOR_CODE_VIEW_CHANGE',
		value: noteVisiblePanes[0] === 'viewer',
	});

	store.dispatch({
		type: 'NOTE_VISIBLE_PANES_SET',
		panes: noteVisiblePanes,
	});

	InteropService.instance().domParser = new DOMParser();
	InteropService.instance().xmlSerializer = new XMLSerializer();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Old class component with implicit state shape; tightening requires structural change to the screen
class RootComponent extends React.Component<Props, any> {
	public async componentDidMount() {
		if (this.props.appState === 'starting') {
			this.props.dispatch({
				type: 'APP_STATE_SET',
				state: 'initializing',
			});

			await initialize();

			this.props.dispatch({
				type: 'APP_STATE_SET',
				state: 'ready',
			});
		}

		await WelcomeUtils.install(Setting.value('locale'), this.props.dispatch);
	}

	private renderSecondaryWindows() {
		return this.props.secondaryWindowStates.map((windowState: WindowState) => {
			return <EditorWindow
				key={`new-window-note-${windowState.windowId}`}
				windowId={windowState.windowId}
				newWindow={true}
			/>;
		});
	}

	private renderCloudFilePreviews() {
		return this.props.cloudFilePreviews.map(preview => {
			return <CloudFilePreviewWindow
				key={`cloud-file-preview-${preview.windowId}`}
				windowId={preview.windowId}
				fileKey={preview.fileKey}
				fileName={preview.fileName}
			/>;
		});
	}

	public render() {
		const theme = themeStyle(this.props.themeId);

		const screens = {
			Main: { screen: MainScreen },
			Import: { screen: ImportScreen, title: () => _('Import') },
			Config: { screen: ConfigScreen, title: () => _('Settings') },
			Resources: { screen: ResourceScreen, title: () => _('Note attachments') },
			ProfileEditor: { screen: ProfileEditor, title: () => _('Manage profiles') },
		};

		return (
			<StyleSheetManager disableVendorPrefixes>
				<ThemeProvider theme={theme}>
					<PopupNotificationProvider>
						<StyleSheetContainer/>
						<MenuBar/>
						<GlobalStyle/>
						<WindowCommandsAndDialogs windowId={defaultWindowId} />
						<Navigator style={navigatorStyle} screens={screens} className={`profile-${this.props.profileConfigCurrentProfileId}`} />
						{this.renderSecondaryWindows()}
						{this.renderCloudFilePreviews()}
					</PopupNotificationProvider>
				</ThemeProvider>
			</StyleSheetManager>
		);
	}
}

const mapStateToProps = (state: AppState) => {
	return {
		zoomFactor: state.settings.windowContentZoomFactor / 100,
		appState: state.appState,
		themeId: state.settings.theme,
		dialogs: state.dialogs,
		profileConfigCurrentProfileId: state.profileConfig.currentProfileId,
		secondaryWindowStates: stateUtils.secondaryWindowStates(state),
		cloudFilePreviews: state.cloudFilePreviews,
	};
};

const Root = connect(mapStateToProps)(RootComponent);

const store = app().store();

const root = createRoot(document.getElementById('react-root'));
root.render(
	<Provider store={store}>
		<ErrorBoundary>
			<Root />
		</ErrorBoundary>
	</Provider>,
);
