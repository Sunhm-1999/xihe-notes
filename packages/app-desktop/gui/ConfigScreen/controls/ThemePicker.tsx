import * as React from 'react';
import { useId } from 'react';
import Setting from '@joplin/lib/models/Setting';
import { themeById } from '@joplin/lib/theme';
import { Theme, ThemeAppearance } from '@joplin/lib/themes/type';
import { _ } from '@joplin/lib/locale';

interface Props {
	themeId: number;
	value: unknown;
	onChange: (event: { value: number })=> void;
}

const ThemePreview: React.FC<{ theme: Theme }> = ({ theme }) => {
	const style = {
		'--theme-preview-background': theme.backgroundColor,
		'--theme-preview-sidebar': theme.backgroundColor2,
		'--theme-preview-text': theme.color,
		'--theme-preview-faded': theme.colorFaded,
		'--theme-preview-accent': theme.urlColor,
	} as React.CSSProperties;

	return (
		<span className='preview' style={style} aria-hidden='true'>
			<span className='sidebar'>
				<span className='mark' />
				<span className='line' />
				<span className='line -short' />
			</span>
			<span className='content'>
				<span className='heading' />
				<span className='line' />
				<span className='line -short' />
				<span className='accent' />
			</span>
		</span>
	);
};

const ThemePicker: React.FC<Props> = props => {
	const radioGroupName = useId();
	const selectedId = Number(props.value);
	const themeOptions = Setting.settingMetadata('theme').options();
	const themes = Object.entries(themeOptions).map(([themeId, label]) => {
		const id = Number(themeId);
		return { id, label: String(label), theme: themeById(id) };
	});

	const groups = [
		{ appearance: ThemeAppearance.Light, label: _('Light themes') },
		{ appearance: ThemeAppearance.Dark, label: _('Dark themes') },
	];

	return (
		<div className='theme-picker' role='group' aria-label={_('Theme')}>
			{groups.map(group => {
				const groupThemes = themes.filter(theme => theme.theme.appearance === group.appearance);
				if (!groupThemes.length) return null;

				const headingId = `${radioGroupName}-${group.appearance}`;
				return (
					<div className='theme-picker-group' key={group.appearance}>
						<div className='title' id={headingId}>{group.label}</div>
						<div className='options' role='group' aria-labelledby={headingId}>
							{groupThemes.map(theme => (
								<label
									className={`theme-option ${theme.id === selectedId ? '-selected' : ''}`}
									key={theme.id}
									onClick={(event) => {
										// The app-wide click handler calls preventDefault for non-input targets,
										// which blocks the native label activation for the spans inside the tile.
										if (event.target instanceof HTMLInputElement) return;
										props.onChange({ value: theme.id });
									}}
								>
									<input
										className='input'
										type='radio'
										name={radioGroupName}
										value={theme.id}
										checked={theme.id === selectedId}
										aria-label={theme.label}
										onChange={() => props.onChange({ value: theme.id })}
									/>
									<span className='card'>
										<ThemePreview theme={theme.theme} />
										<span className='footer'>
											<span className='name'>{theme.label}</span>
											<span className='check' aria-hidden='true' />
										</span>
									</span>
								</label>
							))}
						</div>
					</div>
				);
			})}
		</div>
	);
};

export default ThemePicker;
