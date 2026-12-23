import { EditorCommandType } from '@joplin/editor/types';

const commandMap: Partial<Record<string, EditorCommandType>> = {
	textBold: EditorCommandType.ToggleBolded,
	textItalic: EditorCommandType.ToggleItalicized,
	textCode: EditorCommandType.ToggleCode,
	textBulletedList: EditorCommandType.ToggleBulletedList,
	textNumberedList: EditorCommandType.ToggleNumberedList,
	textCheckbox: EditorCommandType.ToggleCheckList,
	textHeading: EditorCommandType.ToggleHeading,
	textHeading1: EditorCommandType.ToggleHeading1,
	textHeading2: EditorCommandType.ToggleHeading2,
	textHeading3: EditorCommandType.ToggleHeading3,
	textHeading4: EditorCommandType.ToggleHeading4,
	textHeading5: EditorCommandType.ToggleHeading5,
	textTable: EditorCommandType.InsertTable,
	'editor.textTable': EditorCommandType.InsertTable,
	textCodeBlock: EditorCommandType.InsertCodeBlock,
	textHorizontalRule: EditorCommandType.InsertHorizontalRule,
	textSelectAll: EditorCommandType.SelectAll,
	textLink: EditorCommandType.EditLink,
	'editor.undo': EditorCommandType.Undo,
	'editor.redo': EditorCommandType.Redo,
};

const joplinCommandToProseMirrorCommand = (name: string): EditorCommandType|null => {
	return commandMap[name] ?? null;
};

export default joplinCommandToProseMirrorCommand;
