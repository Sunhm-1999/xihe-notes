import * as React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import Setting from '@joplin/lib/models/Setting';
import { _ } from '@joplin/lib/locale';
import ThemePicker from './ThemePicker';

const themeRadio = (themeId: number) => {
	return screen.getAllByRole('radio').find(radio => Number((radio as HTMLInputElement).value) === themeId) as HTMLInputElement;
};

describe('ThemePicker', () => {
	it('offers every configured theme and marks the current one', () => {
		render(<ThemePicker themeId={Setting.THEME_LIGHT} value={Setting.THEME_LIGHT} onChange={jest.fn()} />);

		const options = Setting.settingMetadata('theme').options();
		expect(screen.getAllByRole('radio')).toHaveLength(Object.keys(options).length);
		expect(themeRadio(Setting.THEME_LIGHT).checked).toBe(true);
		expect(themeRadio(Setting.THEME_DARK).checked).toBe(false);
	});

	it('emits the selected theme id', () => {
		const onChange = jest.fn();
		render(<ThemePicker themeId={Setting.THEME_LIGHT} value={Setting.THEME_LIGHT} onChange={onChange} />);

		fireEvent.click(themeRadio(Setting.THEME_NORD));

		expect(onChange).toHaveBeenCalledWith({ value: Setting.THEME_NORD });
	});

	it('selects a theme when the tile content is clicked', () => {
		const onChange = jest.fn();
		render(<ThemePicker themeId={Setting.THEME_LIGHT} value={Setting.THEME_LIGHT} onChange={onChange} />);

		const nordLabel = themeRadio(Setting.THEME_NORD).closest('label');
		fireEvent.click(nordLabel.querySelector('.name'));

		expect(onChange).toHaveBeenCalledWith({ value: Setting.THEME_NORD });
	});

	it('groups themes by appearance', () => {
		render(<ThemePicker themeId={Setting.THEME_LIGHT} value={Setting.THEME_LIGHT} onChange={jest.fn()} />);

		expect(screen.getByRole('group', { name: _('Light themes') })).toBeTruthy();
		expect(screen.getByRole('group', { name: _('Dark themes') })).toBeTruthy();
	});
});
