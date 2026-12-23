import HtmlToMd from '@joplin/lib/HtmlToMd';
import originalMarkupPlugin from './originalMarkupPlugin';
import createTestEditor from '../testing/createTestEditor';

const createMarkupSerializer = (html: string) => {
	const htmlToMarkup = (node: Node) => new HtmlToMd().parse((node as HTMLElement).outerHTML);
	const markup = originalMarkupPlugin(htmlToMarkup);
	const view = createTestEditor({ html, plugins: [markup.plugin] });
	return { view, stateToMarkup: markup.stateToMarkup };
};

describe('originalMarkupPlugin', () => {
	test('should preserve the language of an edited code block', () => {
		const { view, stateToMarkup } = createMarkupSerializer(
			'<pre data-joplin-code-language="go"><code>func main() {}</code></pre>',
		);

		expect(stateToMarkup(view.state).trim()).toBe('```go\nfunc main() {}\n```');
	});

	test('should serialize an empty paragraph as empty markup', () => {
		const { view, stateToMarkup } = createMarkupSerializer('<p></p>');

		expect(stateToMarkup(view.state)).toBe('');
	});
});
