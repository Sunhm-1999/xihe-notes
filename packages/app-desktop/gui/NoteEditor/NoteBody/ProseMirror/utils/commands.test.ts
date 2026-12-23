import { EditorCommandType } from '@joplin/editor/types';
import joplinCommandToProseMirrorCommand from './commands';

describe('commands', () => {
	test.each([
		['textBold', EditorCommandType.ToggleBolded],
		['textItalic', EditorCommandType.ToggleItalicized],
		['textCode', EditorCommandType.ToggleCode],
		['textBulletedList', EditorCommandType.ToggleBulletedList],
		['textNumberedList', EditorCommandType.ToggleNumberedList],
		['textCheckbox', EditorCommandType.ToggleCheckList],
		['textHeading1', EditorCommandType.ToggleHeading1],
		['textTable', EditorCommandType.InsertTable],
		['editor.textTable', EditorCommandType.InsertTable],
		['textCodeBlock', EditorCommandType.InsertCodeBlock],
		['textHorizontalRule', EditorCommandType.InsertHorizontalRule],
		['textLink', EditorCommandType.EditLink],
		['editor.undo', EditorCommandType.Undo],
		['editor.redo', EditorCommandType.Redo],
	])('should map %s', (input, expected) => {
		expect(joplinCommandToProseMirrorCommand(input)).toBe(expected);
	});

	test('should leave commands without a ProseMirror equivalent unmapped', () => {
		expect(joplinCommandToProseMirrorCommand('insertText')).toBeNull();
		expect(joplinCommandToProseMirrorCommand('attachFile')).toBeNull();
		expect(joplinCommandToProseMirrorCommand('notARealCommand')).toBeNull();
	});
});
