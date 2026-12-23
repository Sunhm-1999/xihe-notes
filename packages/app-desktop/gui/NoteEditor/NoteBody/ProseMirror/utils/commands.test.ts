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
		['textCodeBlock', EditorCommandType.InsertCodeBlock],
		['editor.undo', EditorCommandType.Undo],
		['editor.redo', EditorCommandType.Redo],
	])('should map %s', (input, expected) => {
		expect(joplinCommandToProseMirrorCommand(input)).toBe(expected);
	});

	test('should leave commands without a ProseMirror equivalent unmapped', () => {
		expect(joplinCommandToProseMirrorCommand('insertText')).toBeNull();
		expect(joplinCommandToProseMirrorCommand('textLink')).toBeNull();
		expect(joplinCommandToProseMirrorCommand('notARealCommand')).toBeNull();
	});
});
