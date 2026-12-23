import { Theme, ThemeAppearance } from './type';

// This is the default theme in Joplin
const theme: Theme = {
	appearance: ThemeAppearance.Light,

	// Color scheme "1" is the basic one, like used to display the note
	// content. It's deep green-black text on a light working surface.
	backgroundColor: '#FFFFFF',
	backgroundColorTransparent: 'rgba(255,255,255,0.94)',
	oddBackgroundColor: '#F6F9F5',
	color: '#1B2620', // For regular text
	colorError: '#C53E33',
	colorCorrect: '#1F7A54', // Opposite of colorError
	colorWarn: '#8F5609',
	colorWarnUrl: '#0F5E4B',
	colorFaded: '#5E6C62', // For less important text
	dividerColor: '#DEE6DF',
	selectedColor: '#E2F1E9',
	urlColor: '#0F5E4B',
	colorErrorSelected: '#A52D24',
	shadowColor: 'rgba(19, 38, 28, 0.12)',

	// Color scheme "2" is used for the sidebar: ink on pale sage.
	backgroundColor2: '#F4F7F3',
	color2: '#1B2620',
	selectedColor2: '#DCEFE4',
	colorError2: '#B3352B',
	colorPublished2: '#1F6A86',
	colorWarn2: '#8F5609',
	colorWarn3: '#8F5609',
	backgroundColorTransparent2: 'rgba(27, 38, 32, 0.32)',

	// Color scheme "3" is used for the config screens for example/
	// It's dark text over gray background.
	backgroundColor3: '#F5F8F4',
	backgroundColorHover3: '#E9F2EC',
	color3: '#56665C',

	// Color scheme "4" is used for secondary-style buttons.
	backgroundColor4: '#FFFFFF',
	color4: '#0F5E4B',
	backgroundColor4Dimmed: '#DDEFE5',

	raisedBackgroundColor: '#EEF3EE',
	raisedColor: '#1B2620',
	searchMarkerBackgroundColor: '#F6E7A6',
	searchMarkerColor: '#1B2620',

	warningBackgroundColor: '#FBF2DD',
	destructiveColor: '#C53E33',

	tableBackgroundColor: '#F7FAF7',
	codeBackgroundColor: '#F3F7F3',
	codeBorderColor: '#DCE5DE',
	codeColor: '#1B2620',

	blockQuoteOpacity: 0.7,

	codeMirrorTheme: 'default',
	codeThemeCss: 'atom-one-light.css',

	headerBackgroundColor: '#FFFFFF',
	textSelectionColor: '#C7E7DA',
	colorBright2: '#1B2620',
	highlightedColor: '#0F5E4B',
};

export default theme;
