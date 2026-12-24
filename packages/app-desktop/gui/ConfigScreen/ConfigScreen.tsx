import * as React from 'react';
import Sidebar from './Sidebar';
import ButtonBar from './ButtonBar';
import { _ } from '@joplin/lib/locale';
import bridge from '../../services/bridge';
import Setting, { AppType, SettingMetadataSection, SettingValueType } from '@joplin/lib/models/Setting';
import { AppState } from '../../app.reducer';
import EncryptionConfigScreen from '../EncryptionConfigScreen/EncryptionConfigScreen';
import CloudDriveConfigScreen from '../CloudDriveConfigScreen/CloudDriveConfigScreen';
import NoteLockSettings from './controls/NoteLockSettings';
import isNoteLockEnabled from '@joplin/lib/services/noteLock/isNoteLockEnabled';
import LocalVaultService from '@joplin/lib/services/localVault/LocalVaultService';
import { connect } from 'react-redux';
import { themeStyle } from '@joplin/lib/theme';
import * as shared from '@joplin/lib/components/shared/config/config-shared.js';
import restart from '../../services/restart';
import ToggleAdvancedSettingsButton from './controls/ToggleAdvancedSettingsButton';
import { normalizeQuery } from '@joplin/lib/components/shared/config/config-search-text.js';
import { searchResultGroups, matchedSearchSections } from './configSearch';
import AiIndexStatus from './controls/AiIndexStatus';
import AiStatus from './controls/AiStatus';
const { KeymapConfigScreen } = require('../KeymapConfig/KeymapConfigScreen');
import SettingComponent, { UpdateSettingValueEvent } from './controls/SettingComponent';
import shim, { MessageBoxType } from '@joplin/lib/shim';
import { OnChangeEvent } from '../lib/SearchInput/SearchInput';
import highlightSearchText from './searchHighlight';
import SettingsSectionIcon from './SettingsSectionIcon';


interface Font {
	family: string;
}

declare global {
	interface Window {
		queryLocalFonts(): Promise<Font[]>;
		openChangelogLink: ()=> void;
	}
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Old class component without props/state interfaces; tightening requires structural refactor
class ConfigScreenComponent extends React.Component<any, any> {

	// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Constructor signature must match the class's open `any` props type
	public constructor(props: any) {
		super(props);


		this.state = {
			...shared.defaultScreenState,
			selectedSectionName: 'general',
			screenName: '',
			changedSettingKeys: [],
			needRestart: false,
			fonts: [],
			searchQuery: '',
			searchSectionFilter: null,
		};

		this.sidebar_selectionChange = this.sidebar_selectionChange.bind(this);
		this.onCancelClick = this.onCancelClick.bind(this);
		this.onSaveClick = this.onSaveClick.bind(this);
		this.onApplyClick = this.onApplyClick.bind(this);
		this.handleSettingButton = this.handleSettingButton.bind(this);
		this.onSearchQueryChange = this.onSearchQueryChange.bind(this);
		this.onSearchButtonClick = this.onSearchButtonClick.bind(this);
	}

	private onSearchQueryChange(event: OnChangeEvent) {
		this.setState({
			searchQuery: event.value,
			searchSectionFilter: null,
		});
	}

	private onSearchButtonClick() {
		this.setState({
			searchQuery: '',
			searchSectionFilter: null,
		});
	}

	public UNSAFE_componentWillMount() {
		this.setState({ settings: this.props.settings });
	}

	public async componentDidMount() {
		if (this.props.defaultSection) {
			const sections = shared.settingsSections({ device: AppType.Desktop, settings: this.state.settings });
			const defaultSection = sections.some(section => section.name === this.props.defaultSection) ? this.props.defaultSection : 'general';
			this.setState({ selectedSectionName: defaultSection }, () => {
				void this.switchSection(defaultSection);
			});
		}

		const fonts = (await window.queryLocalFonts()).map((font: Font) => font.family);
		const uniqueFonts = [...new Set(fonts)];
		this.setState({ fonts: uniqueFonts });
	}

	private async handleSettingButton(key: string) {
		if (key === 'ai.usage.resetButton') {
			if (!await shim.showConfirmationDialog(_('Reset AI token usage counters?'))) return;
			Setting.setValue('ai.usage.inputTokens', 0);
			Setting.setValue('ai.usage.outputTokens', 0);
			await Setting.saveAll();
		} else if (key === 'ai.chat.testButton') {
			await shared.checkAiConfig(this);
		} else {
			throw new Error(`Unhandled key: ${key}`);
		}
	}

	public sectionByName(name: string) {
		const sections = shared.settingsSections({ device: AppType.Desktop, settings: this.state.settings });
		for (const section of sections) {
			if (section.name === name) return section;
		}

		throw new Error(`Invalid section name: ${name}`);
	}

	public screenFromName(screenName: string) {
		if (screenName === 'encryption') return <EncryptionConfigScreen/>;
		if (screenName === 'keymap') return <KeymapConfigScreen themeId={this.props.themeId}/>;
		if (screenName === 'cloudDrive') return <CloudDriveConfigScreen/>;

		throw new Error(`Invalid screen name: ${screenName}`);
	}

	public async switchSection(name: string) {
		const section = this.sectionByName(name);
		let screenName = '';
		if (section.isScreen) {
			screenName = section.name;

			if (this.hasChanges()) {
				const answer = await shim.showMessageBox(
					_('This will open a new screen. Save your current changes?'),
					{
						type: MessageBoxType.Confirm,
						buttons: [_('Save changes'), _('Discard changes')],
						defaultId: 0,
						cancelId: 1,
					},
				);
				if (answer === 0) {
					await this.saveSettings_();
				}
			}
		}

		this.setState({ selectedSectionName: section.name, screenName: screenName });
	}

	private sidebar_selectionChange(event: { section: SettingMetadataSection }) {
		const sectionName = event.section.name;
		const searchMode = !!normalizeQuery(this.state.searchQuery);

		if (searchMode) {
			this.setState({
				searchSectionFilter: sectionName,
			});
			return;
		}

		void this.switchSection(sectionName);
	}

	public renderSectionDescription(section: SettingMetadataSection) {
		const description = Setting.sectionDescription(section.name, AppType.Desktop);
		if (!description) return null;

		return <div className='settings-page-description'>{description}</div>;
	}

	public sectionToComponent(key: string, section: SettingMetadataSection, settings: Record<string, unknown>, selected: boolean) {
		const theme = themeStyle(this.props.themeId);
		const searchMode = !!normalizeQuery(this.state.searchQuery);

		const createSettingComponents = (advanced: boolean) => {
			const output = [];

			for (let i = 0; i < section.metadatas.length; i++) {
				const md = section.metadatas[i];
				if (!!md.advanced !== advanced) continue;
				const settingComp = this.settingToComponent(md.key, settings[md.key]);
				output.push(settingComp);
			}
			return output;
		};

		const settingComps = createSettingComponents(false);
		const advancedSettingComps = createSettingComponents(true);

		if (section.name === 'ai' && settings['ai.enabled']) {
			const messages = shared.checkAiConfigMessages(this);
			if (messages.length) {
				const result = this.state.checkAiConfigResult;
				const ok = result && result !== 'checking' && result.ok;
				const statusStyle = { ...theme.textStyle, marginTop: 10, color: ok ? theme.color : theme.colorWarn };
				settingComps.push(
					<div key="ai_config_test_status" style={statusStyle} aria-live='polite'>
						{messages[0]}
						{messages.length > 1 ? <p>{messages[1]}</p> : null}
					</div>,
				);
			}
			settingComps.push(<AiIndexStatus key='ai_index_status' />);
			settingComps.push(<AiStatus key='ai_status' />);
		}

		if (section.name === 'noteLock' && isNoteLockEnabled()) {
			settingComps.push(<NoteLockSettings key='note_lock_settings'/>);
		}

		let advancedSettingsButton = null;
		const advancedSettingsSectionStyle = { display: 'none' };
		const advancedSettingsGroupId = `advanced_settings_${key}`;
		const advancedSettingsVisible = this.state.showAdvancedSettings || searchMode;

		if (advancedSettingComps.length) {
			if (!searchMode) {
				advancedSettingsButton = (
					<ToggleAdvancedSettingsButton
						onClick={() => shared.advancedSettingsButton_click(this)}
						advancedSettingsVisible={advancedSettingsVisible}
						aria-controls={advancedSettingsGroupId}
					/>
				);
			}
			advancedSettingsSectionStyle.display = advancedSettingsVisible ? 'block' : 'none';
		}

		return (
			<div key={key} className={`settings-page-section ${searchMode ? '-search' : ''} ${selected ? '' : '-hidden'}`}>
				{!searchMode && !section.isScreen ? (
					<header className='settings-page-header'>
						<h1 className='settings-page-title'>{Setting.sectionNameToLabel(section.name)}</h1>
						{this.renderSectionDescription(section)}
					</header>
				) : null}
				{searchMode ? this.renderSectionDescription(section) : null}
				<div className='setting-rows'>{settingComps}</div>
				{advancedSettingsButton}
				<div
					style={advancedSettingsSectionStyle}
					id={advancedSettingsGroupId}
					role='group'
					className='setting-rows'
				>{advancedSettingComps}</div>
			</div>
		);
	}

	private onUpdateSettingValue = ({ key, value }: UpdateSettingValueEvent) => {
		const md = Setting.settingMetadata(key);
		if (md.needRestart) {
			this.setState({ needRestart: true });
		}
		shared.updateSettingValue(this, key, value);
	};

	private renderSearchHighlightedText = (text: string): React.ReactNode => {
		return highlightSearchText(text, this.state.searchQuery);
	};

	public settingToComponent<T extends string>(key: T, value: SettingValueType<T>) {
		return (
			<SettingComponent
				themeId={this.props.themeId}
				key={key}
				settingKey={key}
				value={value}
				fonts={this.state.fonts}
				onUpdateSettingValue={this.onUpdateSettingValue}
				onSettingButtonClick={this.handleSettingButton}
				renderSearchText={this.renderSearchHighlightedText}
			/>
		);
	}

	private restartMessage() {
		return _('The application must be restarted for these changes to take effect.');
	}

	private async restartApp() {
		await Setting.saveAll();
		await restart();
	}

	private async checkNeedRestart() {
		if (this.state.needRestart) {
			const doItNow = await bridge().showConfirmMessageBox(this.restartMessage(), {
				buttons: [_('Do it now'), _('Later')],
			});

			if (doItNow) await this.restartApp();
		}
	}

	private async applyLocalVaultSettings_(changedSettingKeys: string[]) {
		if (!changedSettingKeys.includes('localVault.path') && !changedSettingKeys.includes('localVault.exportPath')) return;

		try {
			const vaultPath = String(Setting.value('localVault.path') || '').trim();
			const exportPath = String(Setting.value('localVault.exportPath') || '').trim();
			if (vaultPath) await shim.fsDriver().mkdir(vaultPath);
			if (exportPath) await shim.fsDriver().mkdir(exportPath);

			if (changedSettingKeys.includes('localVault.path')) {
				await LocalVaultService.instance().reload();
				const rootFolderId = await LocalVaultService.instance().prepareNotesRoot();
				if (rootFolderId) {
					this.props.dispatch({ type: 'ROOT_FOLDER_SET', id: rootFolderId });
				}
			}
		} catch (error) {
			bridge().showErrorMessageBox(error.message);
		}
	}

	private async saveSettings_() {
		const changedSettingKeys = this.state.changedSettingKeys.slice();
		const done = await shared.saveSettings(this);
		if (!done) return false;

		await this.applyLocalVaultSettings_(changedSettingKeys);
		return true;
	}

	public async onApplyClick() {
		const done = await this.saveSettings_();
		if (!done) return;

		await this.checkNeedRestart();
	}

	public async onSaveClick() {
		const done = await this.saveSettings_();
		if (!done) return;
		await this.checkNeedRestart();
		this.props.dispatch({ type: 'NAV_BACK' });
	}

	public onCancelClick() {
		this.props.dispatch({ type: 'NAV_BACK' });
	}

	public hasChanges() {
		return !!this.state.changedSettingKeys.length;
	}

	public render() {
		const theme = themeStyle(this.props.themeId);
		const searchQuery = normalizeQuery(this.state.searchQuery);
		const searchMode = !!searchQuery;
		const sectionFilter = this.state.searchSectionFilter;

		const settings = this.state.settings;

		const hasChanges = this.hasChanges();

		const settingComps = shared.settingsToComponents2(this, AppType.Desktop, settings, this.state.selectedSectionName);

		// screenComp is a custom config screen, such as the encryption config screen or keymap config screen.
		// These screens handle their own loading/saving of settings and have bespoke rendering.
		// When screenComp is null, it means we are viewing the regular settings.
		const screenComp = this.state.screenName ? <div className="config-screen-content-wrapper" style={{ overflow: 'scroll', flex: 1 }}>{this.screenFromName(this.state.screenName)}</div> : null;

		const shouldHideSettingsContainer = !!screenComp && !searchMode;

		const sections = shared.settingsSections({ device: AppType.Desktop, settings });
		const searchResultGroupItems = searchResultGroups(this.state.searchQuery, sections, AppType.Desktop);
		const matchedSections = matchedSearchSections(sections, searchResultGroupItems);
		const hasValidSectionFilter = !!sectionFilter && matchedSections.some(group => group.section.name === sectionFilter);
		const filteredMatchedSections = hasValidSectionFilter ? matchedSections.filter(group => group.section.name === sectionFilter) : matchedSections;

		const needRestartComp: React.ReactNode = this.state.needRestart ? (
			<div style={{ ...theme.textStyle, padding: 10, paddingLeft: 24, backgroundColor: theme.warningBackgroundColor, color: theme.color }}>
				{this.restartMessage()}
				<a style={{ ...theme.urlStyle, marginLeft: 10 }} href="#" onClick={() => { void this.restartApp(); }}>{_('Restart now')}</a>
			</div>
		) : null;

		const tabComponents: React.ReactNode[] = [];
		if (searchMode) {
			const searchContent = filteredMatchedSections.map(({ section }) => {
				const sectionComp = section.isScreen ? (
					<div className='search-message'>
						{_('This section opens in its own screen and is matched by section title.')}
					</div>
				) : this.sectionToComponent(section.name, section, settings, true);
				if (!sectionComp) return null;

				return (
					<div key={`search-result-${section.name}`}>
						<h2 className='search-section-title'>
							<SettingsSectionIcon sectionName={section.name} className='icon'/>
							{this.renderSearchHighlightedText(Setting.sectionNameToLabel(section.name))}
						</h2>
						{sectionComp}
					</div>
				);
			});

			const noResultsMessage = filteredMatchedSections.length === 0 ? (
				<div className='search-no-results'>
					{_('No matching results')}
				</div>
			) : null;

			tabComponents.push(
				<div
					key='setting-section-search-results'
					id='setting-section-search-results'
					className='setting-tab-panel'
					role='region'
					aria-label={_('Search results')}
				>
					<div className='search-results'>
						<div aria-live='polite' aria-atomic='true' style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0,0,0,0)', whiteSpace: 'nowrap' }}>
							{filteredMatchedSections.length === 0 ? _('No matching results') : _('%d sections found', filteredMatchedSections.length)}
						</div>
						<h1 className='settings-page-title'>{_('Search results')}</h1>
						<div className='search-filter-control'>
							{hasValidSectionFilter ?
								_('Filtered by section [%s]', Setting.sectionNameToLabel(sectionFilter)) :
								_('Showing all matching settings')}
							{hasValidSectionFilter ? (
								<button
									type='button'
									className='link-button'
									onClick={() => {
										this.setState({ searchSectionFilter: null });
									}}
								>
									{_('Show all results')}
								</button>
							) : null}
						</div>
						{searchContent}
						{noResultsMessage}
					</div>
				</div>,
			);
		} else {
			for (const section of sections) {
				const sectionId = `setting-section-${section.name}`;
				let content = null;
				const visible = section.name === this.state.selectedSectionName;
				if (visible) {
					content = (
						<>
							{screenComp}
							<div className={`config-screen-settings-container ${shouldHideSettingsContainer ? 'hidden' : ''}`}>{settingComps}</div>
						</>
					);
				}

				tabComponents.push(
					<div
						key={sectionId}
						id={sectionId}
						className={`setting-tab-panel ${!visible ? '-hidden' : ''}`}
						hidden={!visible}
						aria-labelledby={`setting-tab-${section.name}`}
						tabIndex={0}
						role='tabpanel'
					>
						{content}
					</div>,
				);
			}
		}

		return (
			<div className="config-screen" role="main" style={{ height: this.props.style.height }}>
				<Sidebar
					selection={searchMode ? (sectionFilter ?? matchedSections[0]?.section.name ?? this.state.selectedSectionName) : this.state.selectedSectionName}
					onSelectionChange={this.sidebar_selectionChange}
					sections={sections}
					searchQuery={this.state.searchQuery}
					onSearchQueryChange={this.onSearchQueryChange}
					onSearchButtonClick={this.onSearchButtonClick}
					searchResultGroups={searchResultGroupItems}
				/>
				<div className='main'>
					{needRestartComp}
					{tabComponents}
					<ButtonBar
						hasChanges={hasChanges}
						backButtonTitle={hasChanges && (!screenComp || searchMode) ? _('Cancel') : _('Back')}
						onCancelClick={this.onCancelClick}
						onSaveClick={screenComp && !searchMode ? undefined : this.onSaveClick}
						onApplyClick={screenComp && !searchMode ? undefined : this.onApplyClick}
					/>
				</div>
			</div>
		);
	}
}

const mapStateToProps = (state: AppState) => {
	return {
		themeId: state.settings.theme,
		settings: state.settings,
		locale: state.settings.locale,
	};
};

export default connect(mapStateToProps)(ConfigScreenComponent);
