import markupLanguageUtils from '@joplin/lib/utils/markupLanguageUtils';
import type { MarkupLanguage } from '@joplin/renderer/types';

let markupToHtml_: ReturnType<typeof markupLanguageUtils.newMarkupToHtml> = null;

const getMarkupToHtml = () => {
	if (!markupToHtml_) markupToHtml_ = markupLanguageUtils.newMarkupToHtml();
	return markupToHtml_;
};

const maxExcerptLength = 180;

export default function noteExcerpt(markupLanguage: number, body: string) {
	if (!body) return '';

	const plainText = getMarkupToHtml().stripMarkup(markupLanguage as MarkupLanguage, body, { collapseWhiteSpaces: true });
	const characters = Array.from(plainText.trim());
	if (characters.length <= maxExcerptLength) return characters.join('');

	return `${characters.slice(0, maxExcerptLength).join('').trimEnd()}…`;
}
