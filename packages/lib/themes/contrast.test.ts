import light from './light';
import dark from './dark';
import githubLight from './githubLight';
import githubDark from './githubDark';
import oneDark from './oneDark';
import catppuccinLatte from './catppuccinLatte';
import catppuccinMocha from './catppuccinMocha';
import tokyoNight from './tokyoNight';
import type { Theme } from './type';

const luminance = (color: string) => {
	const channels = [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16) / 255);
	const linear = channels.map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
	return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
};

const contrast = (foreground: string, background: string) => {
	const foregroundLuminance = luminance(foreground);
	const backgroundLuminance = luminance(background);
	return (Math.max(foregroundLuminance, backgroundLuminance) + 0.05) / (Math.min(foregroundLuminance, backgroundLuminance) + 0.05);
};

const surfaces = (theme: Theme) => [
	theme.backgroundColor,
	theme.backgroundColor2,
	theme.backgroundColor3,
	theme.backgroundColorHover3,
	theme.selectedColor,
	theme.selectedColor2,
];

describe('themes/contrast', () => {
	test.each([
		['light', light],
		['dark', dark],
		['githubLight', githubLight],
		['githubDark', githubDark],
		['oneDark', oneDark],
		['catppuccinLatte', catppuccinLatte],
		['catppuccinMocha', catppuccinMocha],
		['tokyoNight', tokyoNight],
	])('%s faded text meets the 4.5:1 floor on working and selected surfaces', (_name, theme) => {
		for (const surface of surfaces(theme)) {
			expect(contrast(theme.colorFaded, surface)).toBeGreaterThanOrEqual(4.5);
		}
	});
});
