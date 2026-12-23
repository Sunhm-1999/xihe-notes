import { WindowControl } from '../../utils/useWindowControl';
import canUseNativeUndo from './canUseNativeUndo';

const createControl = (activeElement: HTMLElement) => {
	return {
		getFocusedDocument: () => ({ activeElement }),
	} as unknown as WindowControl;
};

describe('canUseNativeUndo', () => {
	test.each([
		{ label: 'a ProseMirror editor', containerClass: 'note-editor-prosemirror', expected: false },
		{ label: 'a regular input', containerClass: 'other', expected: true },
	])('should return $expected for $label', ({ containerClass, expected }) => {
		const container = document.createElement('div');
		container.className = containerClass;
		const editor = document.createElement('div');
		container.appendChild(editor);
		document.body.appendChild(container);

		expect(canUseNativeUndo(createControl(editor))).toBe(expected);
	});
});
