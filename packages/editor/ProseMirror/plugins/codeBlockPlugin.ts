import { Node } from 'prosemirror-model';
import { EditorView, NodeView, ViewMutationRecord } from 'prosemirror-view';
import { Plugin } from 'prosemirror-state';
import { _ } from '@joplin/lib/locale';
import { focus } from '@joplin/lib/utils/focusHandler';

const languageOptions = [
	['', 'Plain Text'],
	['bash', 'Bash'],
	['c', 'C'],
	['cpp', 'C++'],
	['csharp', 'C#'],
	['css', 'CSS'],
	['dart', 'Dart'],
	['dockerfile', 'Dockerfile'],
	['go', 'Go'],
	['html', 'HTML'],
	['java', 'Java'],
	['javascript', 'JavaScript'],
	['json', 'JSON'],
	['kotlin', 'Kotlin'],
	['markdown', 'Markdown'],
	['php', 'PHP'],
	['python', 'Python'],
	['r', 'R'],
	['ruby', 'Ruby'],
	['rust', 'Rust'],
	['sql', 'SQL'],
	['swift', 'Swift'],
	['typescript', 'TypeScript'],
	['xml', 'XML'],
	['yaml', 'YAML'],
];

const createLanguageSelect = (language: string) => {
	const select = document.createElement('select');
	select.className = 'joplin-prosemirror-code-block-language';
	select.setAttribute('aria-label', _('Language'));
	select.title = _('Language');

	for (const [value, label] of languageOptions) {
		const option = document.createElement('option');
		option.value = value;
		option.textContent = value ? label : _('Plain Text');
		select.appendChild(option);
	}

	if (language && !languageOptions.some(option => option[0] === language)) {
		const option = document.createElement('option');
		option.value = language;
		option.textContent = language;
		select.appendChild(option);
	}

	select.value = language;
	return select;
};

class CodeBlockView implements NodeView {
	public readonly dom: HTMLDivElement;
	public readonly contentDOM: HTMLElement;
	private readonly languageSelect: HTMLSelectElement;
	private node: Node;

	public constructor(node: Node, private readonly view: EditorView, private readonly getPos: ()=> number|undefined) {
		this.node = node;
		this.dom = document.createElement('div');
		this.dom.className = 'joplin-prosemirror-code-block';

		const header = document.createElement('div');
		header.className = 'joplin-prosemirror-code-block-header';
		header.setAttribute('contenteditable', 'false');

		const label = document.createElement('span');
		label.className = 'joplin-prosemirror-code-block-label';
		label.textContent = _('Code Block');
		header.appendChild(label);

		this.languageSelect = createLanguageSelect(node.attrs.language ?? '');
		header.appendChild(this.languageSelect);

		const pre = document.createElement('pre');
		const code = document.createElement('code');
		code.className = 'joplin-prosemirror-code-block-content';
		pre.appendChild(code);
		this.contentDOM = code;

		this.dom.append(header, pre);
		this.languageSelect.addEventListener('change', this.onLanguageChange);
	}

	public update(node: Node) {
		if (node.type !== this.node.type) return false;
		this.node = node;
		const language = node.attrs.language ?? '';
		if (this.languageSelect.value !== language) this.languageSelect.value = language;
		return true;
	}

	public stopEvent(event: Event) {
		return !!(event.target as HTMLElement)?.closest?.('.joplin-prosemirror-code-block-header');
	}

	public ignoreMutation(mutation: ViewMutationRecord) {
		return !!(mutation.target as HTMLElement)?.closest?.('.joplin-prosemirror-code-block-header');
	}

	private readonly onLanguageChange = () => {
		const position = this.getPos();
		if (typeof position !== 'number') return;
		this.view.dispatch(
			this.view.state.tr.setNodeAttribute(position, 'language', this.languageSelect.value),
		);
		focus('ProseMirror::codeBlockLanguage', this.view.dom);
	};
}

export default function codeBlockPlugin() {
	return new Plugin({
		props: {
			nodeViews: {
				pre_block: (node, view, getPos) => new CodeBlockView(node, view, getPos),
			},
		},
	});
}
