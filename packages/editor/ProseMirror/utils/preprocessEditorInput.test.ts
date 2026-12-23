import preprocessEditorInput from './preprocessEditorInput';
import { DOMParser as ProseMirrorDomParser } from 'prosemirror-model';
import schema from '../schema';

describe('preprocessEditorInput', () => {
	test.each([
		{
			label: 'Should add the correct original markup for a multi-line paragraph',
			originalHtml: `<p
					class="maps-to-line"
					source-line="0"
					source-line-end="2"
				>Test<br>Testing...</p>`,
			source: 'Test<br>Testing...\n\nTest!',
			expected: (dom: Document) => {
				expect(
					dom.querySelector('p').getAttribute('data-original-markup'),
				).toBe('Test<br>Testing...\n');
			},
		},
		{
			label: 'Should add the correct original markup for a list',
			// Joplin lists don't have toplevel source-line and source-line-end attributes.
			// As such, preprocessEditorInput should fetch this information from the list items.
			originalHtml: `<ul>
				<li class="maps-to-line" source-line="0" source-line-end="1">Testing...</li>
				<li class="maps-to-line" source-line="1" source-line-end="2">Test.</li>
			</ul>`,
			source: '- Testing...\n- Test',
			expected: (dom: Document) => {
				expect(
					dom.querySelector('ul').getAttribute('data-original-markup'),
				).toBe('- Testing...\n- Test');
			},
		},
	])('should add a "data-original-markup" attribute to toplevel nodes: $label', ({ originalHtml, source, expected }) => {
		const dom = new DOMParser().parseFromString(originalHtml, 'text/html');
		preprocessEditorInput(dom, source);
		expected(dom);
	});

	test('should convert rendered fenced code blocks to inline code blocks', () => {
		const source = '```go\nfunc main() {}\n```';
		const html = [
			'<div class="joplin-editable" data-original-markup="',
			'&#96;&#96;&#96;go&#10;func main() {}&#10;&#96;&#96;&#96;',
			'">',
			'<pre class="joplin-source" hidden data-joplin-language="go" data-joplin-source-open="&#96;&#96;&#96;go&#10;" data-joplin-source-close="&#10;&#96;&#96;&#96;">func main() {}</pre>',
			'<pre class="hljs"><code><span class="hljs-keyword">func</span> main() {}</code></pre>',
			'</div>',
		].join('');
		const dom = new DOMParser().parseFromString(html, 'text/html');

		preprocessEditorInput(dom, source);

		expect(dom.querySelector('.joplin-editable')).toBeNull();
		const pre = dom.querySelector('pre');
		expect(pre.getAttribute('data-joplin-code-language')).toBe('go');
		expect(pre.textContent).toBe('func main() {}');

		const parsed = ProseMirrorDomParser.fromSchema(schema).parse(dom);
		expect(parsed.firstChild.type).toBe(schema.nodes.pre_block);
		expect(parsed.firstChild.attrs.language).toBe('go');
		expect(parsed.firstChild.textContent).toBe('func main() {}');
	});
});
