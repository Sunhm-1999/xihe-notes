import Setting, { AppType, SettingItemSubType } from '@joplin/lib/models/Setting';
import * as React from 'react';
import { useCallback, useId } from 'react';
import control_PluginsStates from './plugins/PluginsStates';
import control_GlobalHotkeyInput from './GlobalHotkeyInput';
import bridge from '../../../services/bridge';
import { _ } from '@joplin/lib/locale';
import Button, { ButtonLevel, ButtonSize } from '../../Button/Button';
import FontSearch from './FontSearch';
import ThemePicker from './ThemePicker';
import * as pathUtils from '@joplin/lib/path-utils';
import SettingLabel from './SettingLabel';
import SettingDescription from './SettingDescription';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Each control component has different prop types
const settingKeyToControl: Record<string, React.FC<any>> = {
	'plugins.states': control_PluginsStates,
	'globalHotkey': control_GlobalHotkeyInput,
	'theme': ThemePicker,
};

export interface UpdateSettingValueEvent {
	key: string;
	value: unknown;
}

interface Props {
	themeId: number;
	settingKey: string;
	value: unknown;
	fonts: string[];
	onUpdateSettingValue: (event: UpdateSettingValueEvent)=> void;
	onSettingButtonClick: (key: string)=> void;
	renderSearchText?: (text: string)=> React.ReactNode;
}

const SettingComponent: React.FC<Props> = props => {
	const output: React.ReactNode = null;

	const updateSettingValue = useCallback((key: string, value: unknown) => {
		props.onUpdateSettingValue({ key, value });
	}, [props.onUpdateSettingValue]);

	const renderText = useCallback((text: string): React.ReactNode => {
		if (!props.renderSearchText) return text;
		return props.renderSearchText(text);
	}, [props.renderSearchText]);

	const key = props.settingKey;
	const md = Setting.settingMetadata(key);

	const descriptionText = Setting.keyDescription(key, AppType.Desktop);
	const inputId = useId();
	const descriptionId = useId();
	const descriptionComp = <SettingDescription id={descriptionId} text={descriptionText} renderText={renderText}/>;

	const rowInfo = (label: React.ReactNode) => (
		<div className='setting-row-info'>
			{label}
			{descriptionComp}
		</div>
	);

	if (key in settingKeyToControl) {
		const CustomSettingComponent = settingKeyToControl[key];
		const label = md.label ? <SettingLabel text={md.label()} htmlFor={null} renderText={renderText}/> : null;
		return (
			<div className='setting-row -wide'>
				{rowInfo(label)}
				<div className='setting-row-control'>
					<CustomSettingComponent
						value={props.value}
						themeId={props.themeId}
						onChange={(event: { value: unknown }) => {
							updateSettingValue(key, event.value);
						}}
					/>
				</div>
			</div>
		);
	} else if (md.isEnum) {
		const value = props.value as string;

		const items = [];
		const settingOptions = md.options();
		const array = Setting.enumOptionsToValueLabels(settingOptions, md.optionsOrder ? md.optionsOrder() : [], {
			valueKey: 'key',
			labelKey: 'label',
		});

		for (let i = 0; i < array.length; i++) {
			const e = array[i];
			items.push(
				<option value={e.key.toString()} key={e.key}>
					{settingOptions[e.key]}
				</option>,
			);
		}

		return (
			<div className='setting-row'>
				{rowInfo(<SettingLabel htmlFor={inputId} text={md.label()} renderText={renderText}/>)}
				<div className='setting-row-control'>
					<select
						value={value}
						className='setting-select-control'
						onChange={(event) => {
							updateSettingValue(key, event.target.value);
						}}
						id={inputId}
						aria-describedby={descriptionId}
					>
						{items}
					</select>
				</div>
			</div>
		);
	} else if (md.type === Setting.TYPE_BOOL) {
		const value = props.value as boolean;

		return (
			<div className='setting-row -toggle'>
				{rowInfo(<SettingLabel htmlFor={inputId} text={md.label()} renderText={renderText}/>)}
				<div className='setting-row-control'>
					<input
						id={inputId}
						type="checkbox"
						className='setting-checkbox'
						checked={!!value}
						onChange={event => updateSettingValue(key, event.target.checked)}

						// Prefer aria-details to aria-describedby for checkbox inputs --
						// on MacOS, VoiceOver reads "checked"/"unchecked" only after reading the
						// potentially-lengthy description. For other input types, the input value
						// is read first.
						aria-details={descriptionId}
					/>
				</div>
			</div>
		);
	} else if (md.type === Setting.TYPE_STRING) {
		const value = props.value as string;
		const inputType = md.secure === true ? 'password' : 'text';

		if (md.subType === 'file_path_and_args' || md.subType === 'file_path' || md.subType === 'directory_path') {
			const splitCmd = (cmdString: string) => {
				// Normally not necessary but certain plugins found a way to
				// set the set the value to "undefined", leading to a crash.
				// This is now fixed at the model level but to be sure we
				// check here too, to handle any already existing data.
				// https://github.com/laurent22/joplin/issues/7621
				if (!cmdString) cmdString = '';
				const path = pathUtils.extractExecutablePath(cmdString);
				const args = cmdString.substr(path.length + 1);
				return [pathUtils.unquotePath(path), args];
			};

			const joinCmd = (cmdArray: string[]) => {
				if (!cmdArray[0] && !cmdArray[1]) return '';
				let cmdString = pathUtils.quotePath(cmdArray[0]);
				if (!cmdString) cmdString = '""';
				if (cmdArray[1]) cmdString += ` ${cmdArray[1]}`;
				return cmdString;
			};

			const onPathChange: React.ChangeEventHandler<HTMLInputElement> = event => {
				if (md.subType === 'file_path_and_args') {
					const cmd = splitCmd(value);
					cmd[0] = event.target.value;
					updateSettingValue(key, joinCmd(cmd));
				} else {
					updateSettingValue(key, event.target.value);
				}
			};

			const onArgsChange: React.ChangeEventHandler<HTMLInputElement> = event => {
				const cmd = splitCmd(value);
				cmd[1] = event.target.value;
				updateSettingValue(key, joinCmd(cmd));
			};

			const browseButtonClick = async () => {
				if (md.subType === 'directory_path') {
					const paths = await bridge().showOpenDialog({
						properties: ['openDirectory', 'createDirectory'],
					});
					if (!paths || !paths.length) return;
					updateSettingValue(key, paths[0]);
				} else {
					const paths = await bridge().showOpenDialog();
					if (!paths || !paths.length) return;

					if (md.subType === 'file_path') {
						updateSettingValue(key, paths[0]);
					} else {
						const cmd = splitCmd(value);
						cmd[0] = paths[0];
						updateSettingValue(key, joinCmd(cmd));
					}
				}
			};

			const cmd = splitCmd(value);
			const path = md.subType === 'file_path_and_args' ? cmd[0] : value;

			const argInputId = `setting_path_arg_${key}`;
			const labelId = `setting_label_${key}`;
			const pathLabelId = `setting_path_label_${key}`;
			const argLabelId = `setting_arg_label_${key}`;
			const argComp = md.subType !== 'file_path_and_args' ? null : (
				<div className='setting-field'>
					<label
						className='setting-field-label'
						htmlFor={argInputId}
						id={argLabelId}
					>{_('Arguments:')}</label>
					<input
						type={inputType}
						className='setting-input'
						onChange={onArgsChange}
						value={cmd[1]}
						spellCheck={false}
						id={argInputId}
						aria-labelledby={`${labelId} ${argLabelId}`}
						aria-describedby={descriptionId}
					/>
				</div>
			);

			return (
				<div className='setting-row'>
					{rowInfo(<SettingLabel id={labelId} text={md.label()} htmlFor={null} renderText={renderText}/>)}
					<div className='setting-row-control setting-path-control'>
						<div className='setting-field'>
							<label
								className='setting-field-label'
								htmlFor={inputId}
								id={pathLabelId}
							>{_('Path:')}</label>
							<div className='setting-field-line'>
								<input
									type={inputType}
									className='setting-input'
									onChange={onPathChange}
									value={path}
									spellCheck={false}
									id={inputId}
									aria-labelledby={`${labelId} ${pathLabelId}`}
									aria-describedby={descriptionId}
								/>
								<Button
									level={ButtonLevel.Secondary}
									title={_('Browse...')}
									onClick={browseButtonClick}
									size={ButtonSize.Normal}
								/>
							</div>
						</div>
						{argComp}
					</div>
				</div>
			);
		} else {
			const onTextChange: React.ChangeEventHandler<HTMLInputElement> = event => {
				updateSettingValue(key, event.target.value);
			};
			return (
				<div className='setting-row'>
					{rowInfo(<SettingLabel text={md.label()} htmlFor={inputId} renderText={renderText}/>)}
					<div className='setting-row-control'>
						{
							md.subType === SettingItemSubType.FontFamily || md.subType === SettingItemSubType.MonospaceFontFamily ?
								<FontSearch
									type={inputType}
									style={{ width: '100%' }}
									value={props.value as string}
									availableFonts={props.fonts}
									onChange={fontFamily => updateSettingValue(key, fontFamily)}
									subtype={md.subType}
									inputId={inputId}
								/> :
								<input
									type={inputType}
									className='setting-input'
									value={props.value as string|number}
									onChange={onTextChange}
									spellCheck={false}
									id={inputId}
									aria-describedby={descriptionId}
								/>
						}
					</div>
				</div>
			);
		}
	} else if (md.type === Setting.TYPE_INT) {
		const value = props.value as number;

		const onNumChange: React.ChangeEventHandler<HTMLInputElement> = (event) => {
			updateSettingValue(key, event.target.value);
		};

		const unitLabel = md.unitLabel ? md.unitLabel(null) : null;
		const unitId = `${inputId}-unit`;

		return (
			<div className='setting-row'>
				{rowInfo(<SettingLabel htmlFor={inputId} text={md.label()} renderText={renderText}/>)}
				<div className='setting-row-control'>
					<div className='setting-number'>
						<input
							type="number"
							className='setting-input setting-number-input'
							value={value}
							onChange={onNumChange}
							min={md.minimum}
							max={md.maximum}
							step={md.step}
							spellCheck={false}
							id={inputId}
							aria-describedby={unitLabel ? `${descriptionId} ${unitId}` : descriptionId}
						/>
						{unitLabel ? <span className='unit' id={unitId}>{unitLabel}</span> : null}
					</div>
				</div>
			</div>
		);
	} else if (md.type === Setting.TYPE_BUTTON) {
		const labelComp = md.hideLabel ? null : (
			<SettingLabel text={md.label()} htmlFor={null} renderText={renderText} />
		);

		return (
			<div className='setting-row'>
				{rowInfo(labelComp)}
				<div className='setting-row-control'>
					<Button
						level={ButtonLevel.Secondary}
						title={md.label()}
						onClick={md.onClick ? md.onClick : () => props.onSettingButtonClick(key)}
					/>
				</div>
			</div>
		);
	} else {
		console.warn(`Type not implemented: ${key}`);
	}

	return output;
};

export default SettingComponent;
