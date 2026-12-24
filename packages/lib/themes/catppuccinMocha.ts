import { Theme, ThemeAppearance } from './type';

const theme: Theme = {
	appearance: ThemeAppearance.Dark,

	backgroundColor: '#1E1E2E',
	backgroundColorTransparent: 'rgba(30, 30, 46, 0.94)',
	oddBackgroundColor: '#181825',
	color: '#CDD6F4',
	colorError: '#F38BA8',
	colorCorrect: '#A6E3A1',
	colorWarn: '#F9E2AF',
	colorWarnUrl: '#89B4FA',
	colorFaded: '#BAC2DE',
	dividerColor: '#313244',
	selectedColor: '#313244',
	urlColor: '#89B4FA',
	colorErrorSelected: '#F5A3B8',
	shadowColor: 'rgba(17, 17, 27, 0.5)',

	backgroundColor2: '#181825',
	color2: '#CDD6F4',
	selectedColor2: '#313244',
	colorError2: '#F38BA8',
	colorPublished2: '#89B4FA',
	colorWarn2: '#F9E2AF',
	colorWarn3: '#F9E2AF',
	backgroundColorTransparent2: 'rgba(17, 17, 27, 0.5)',

	backgroundColor3: '#181825',
	backgroundColorHover3: '#313244',
	color3: '#BAC2DE',

	backgroundColor4: '#313244',
	color4: '#89B4FA',
	backgroundColor4Dimmed: '#45475A',

	raisedBackgroundColor: '#313244',
	raisedColor: '#CDD6F4',
	searchMarkerBackgroundColor: '#45475A',
	searchMarkerColor: '#F9E2AF',

	warningBackgroundColor: '#3A2D36',
	destructiveColor: '#F38BA8',

	tableBackgroundColor: '#1E1E2E',
	codeBackgroundColor: '#181825',
	codeBorderColor: '#313244',
	codeColor: '#CDD6F4',

	blockQuoteOpacity: 0.7,

	codeMirrorTheme: 'material-darker',
	codeThemeCss: 'atom-one-dark-reasonable.css',

	headerBackgroundColor: '#181825',
	textSelectionColor: '#45475A',
	colorBright2: '#CDD6F4',
	highlightedColor: '#89B4FA',
};

export default theme;
