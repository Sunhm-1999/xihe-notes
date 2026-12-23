import { TextSelection } from 'prosemirror-state';
import createTestEditor from './testing/createTestEditor';
import { applyBlockMenuItem, BlockMenuItem, getActiveTopLevelBlock } from './blockMenu';

const select = (editor: ReturnType<typeof createTestEditor>, pos: number) => {
	editor.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, pos)));
};

describe('blockMenu', () => {
	test('should turn a paragraph into a heading and then a different heading level', () => {
		const editor = createTestEditor({ html: '<p>Hello</p>' });
		select(editor, 1);

		expect(applyBlockMenuItem(editor, BlockMenuItem.Heading2)).toBe(true);
		expect(editor.state.doc.firstChild.type.name).toBe('heading');
		expect(editor.state.doc.firstChild.attrs.level).toBe(2);

		expect(applyBlockMenuItem(editor, BlockMenuItem.Heading1)).toBe(true);
		expect(editor.state.doc.firstChild.attrs.level).toBe(1);
	});

	test('should turn a heading back into a paragraph', () => {
		const editor = createTestEditor({ html: '<h2>Hello</h2>' });
		select(editor, 1);

		expect(applyBlockMenuItem(editor, BlockMenuItem.Paragraph)).toBe(true);
		expect(editor.state.doc.firstChild.type.name).toBe('paragraph');
	});

	test('should turn a paragraph into an empty-language code block', () => {
		const editor = createTestEditor({ html: '<p>func main() {}</p>' });
		select(editor, 1);

		expect(applyBlockMenuItem(editor, BlockMenuItem.CodeBlock)).toBe(true);
		expect(editor.state.doc.firstChild.type.name).toBe('pre_block');
		expect(editor.state.doc.firstChild.attrs.language).toBe('');
		expect(editor.state.doc.firstChild.textContent).toBe('func main() {}');
	});

	test.each([
		{ item: BlockMenuItem.BulletList, nodeType: 'bullet_list' },
		{ item: BlockMenuItem.OrderedList, nodeType: 'ordered_list' },
		{ item: BlockMenuItem.CheckList, nodeType: 'task_list' },
	])('should turn a paragraph into a $nodeType', ({ item, nodeType }) => {
		const editor = createTestEditor({ html: '<p>Hello</p>' });
		select(editor, 1);

		expect(applyBlockMenuItem(editor, item)).toBe(true);
		expect(editor.state.doc.firstChild.type.name).toBe(nodeType);
	});

	test('should turn a paragraph into a blockquote', () => {
		const editor = createTestEditor({ html: '<p>Hello</p>' });
		select(editor, 1);

		expect(applyBlockMenuItem(editor, BlockMenuItem.Blockquote)).toBe(true);
		expect(editor.state.doc.firstChild.type.name).toBe('blockquote');
	});

	test('should insert a horizontal rule and a trailing paragraph after the active block', () => {
		const editor = createTestEditor({ html: '<p>Hello</p><p>Next</p>' });
		select(editor, 1);

		expect(applyBlockMenuItem(editor, BlockMenuItem.HorizontalRule)).toBe(true);
		expect(editor.state.doc.firstChild.type.name).toBe('paragraph');
		expect(editor.state.doc.child(1).type.name).toBe('horizontal_rule');
		expect(editor.state.doc.child(2).type.name).toBe('paragraph');
		expect(editor.state.doc.child(2).textContent).toBe('Next');
		expect(editor.state.selection.$from.parent.type.name).toBe('paragraph');
	});

	test('should return the top-level block that contains the selection', () => {
		const editor = createTestEditor({ html: '<ul><li><p>One</p></li></ul><p>Two</p>' });
		select(editor, 4);

		const block = getActiveTopLevelBlock(editor.state);
		expect(block.node.type.name).toBe('bullet_list');
		expect(block.from).toBe(0);
	});

	test.each([
		{ item: BlockMenuItem.Heading2, nodeType: 'heading' },
		{ item: BlockMenuItem.CodeBlock, nodeType: 'pre_block' },
		{ item: BlockMenuItem.Blockquote, nodeType: 'blockquote' },
	])('should turn a list item into a $nodeType', ({ item, nodeType }) => {
		const editor = createTestEditor({ html: '<ul><li><p>One</p></li></ul>' });
		select(editor, 4);

		expect(applyBlockMenuItem(editor, item)).toBe(true);
		expect(editor.state.doc.firstChild.type.name).toBe(nodeType);
		expect(editor.state.doc.textContent).toBe('One');
	});

	test('should lift a nested list item out of every list before changing its type', () => {
		const editor = createTestEditor({ html: '<ul><li><p>Outer</p><ul><li><p>Inner</p></li></ul></li></ul>' });
		let innerTextPosition = 0;
		editor.state.doc.descendants((node, position) => {
			if (node.isText && node.text === 'Inner') innerTextPosition = position + 1;
		});
		select(editor, innerTextPosition);

		expect(applyBlockMenuItem(editor, BlockMenuItem.Heading2)).toBe(true);
		expect(editor.state.selection.$from.parent.type.name).toBe('heading');
		expect(editor.state.selection.$from.parent.textContent).toBe('Inner');
	});
});
