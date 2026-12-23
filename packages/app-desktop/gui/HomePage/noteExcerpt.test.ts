import { MarkupLanguage } from '@joplin/renderer/types';
import noteExcerpt from './noteExcerpt';

describe('noteExcerpt', () => {
	it('strips markup and collapses whitespace', () => {
		const excerpt = noteExcerpt(MarkupLanguage.Markdown, '# Heading\n\nThis is **bold** and [a link](https://example.com).\n\n- First item');

		expect(excerpt).toBe('Heading This is bold and a link. First item');
	});

	it('returns an empty string for an empty body', () => {
		expect(noteExcerpt(MarkupLanguage.Markdown, '')).toBe('');
	});

	it('truncates long plain text with an ellipsis', () => {
		const excerpt = noteExcerpt(MarkupLanguage.Markdown, '字'.repeat(200));

		expect(Array.from(excerpt)).toHaveLength(181);
		expect(excerpt.endsWith('…')).toBe(true);
	});
});
