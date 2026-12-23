import createTestEditor from '../testing/createTestEditor';
import codeBlockPlugin from './codeBlockPlugin';
import { _ } from '@joplin/lib/locale';

describe('codeBlockPlugin', () => {
	test('should show the current language and update the node when the language changes', () => {
		const parent = document.createElement('div');
		document.body.appendChild(parent);
		const editor = createTestEditor({
			parent,
			html: '<pre data-joplin-code-language="javascript"><code>const value = 1;</code></pre>',
			plugins: [codeBlockPlugin()],
		});

		const select = parent.querySelector('.joplin-prosemirror-code-block-language') as HTMLSelectElement;
		expect(select).not.toBeNull();
		expect(select.value).toBe('javascript');
		expect(parent.querySelector('.joplin-prosemirror-code-block')?.getAttribute('contenteditable')).toBeNull();

		select.value = 'go';
		select.dispatchEvent(new Event('change', { bubbles: true }));

		expect(editor.state.doc.firstChild.attrs.language).toBe('go');
		expect(editor.state.doc.firstChild.textContent).toBe('const value = 1;');
	});

	test('should show Plain Text for a code block without a language', () => {
		const parent = document.createElement('div');
		document.body.appendChild(parent);
		createTestEditor({
			parent,
			html: '<pre data-joplin-code-language=""><code></code></pre>',
			plugins: [codeBlockPlugin()],
		});

		const select = parent.querySelector('.joplin-prosemirror-code-block-language') as HTMLSelectElement;
		expect(select.value).toBe('');
		expect(select.options[select.selectedIndex].textContent).toBe(_('Plain Text'));
	});
});
