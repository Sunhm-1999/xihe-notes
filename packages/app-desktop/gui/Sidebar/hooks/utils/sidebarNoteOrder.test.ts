import { ListItem, ListItemType, NoteListItem } from '../../types';
import { getNoteDropIndex, getNoteDropPosition, getNoteIdsInFolder, getOrderedDraggedNoteIds, NoteDropEdge } from './sidebarNoteOrder';
import { NoteEntity } from '@joplin/lib/services/database/types';

const makeNoteItem = (id: string, folderId = 'folder', note: Partial<NoteEntity> = {}): NoteListItem => ({
	kind: ListItemType.Note,
	key: id,
	label: id,
	note: { id, parent_id: folderId, ...note } as NoteEntity,
	folderId,
	depth: 2,
	hasChildren: false,
});

const getResultingOrder = (order: string[], draggedIds: string[], targetId: string, edge: NoteDropEdge) => {
	const index = getNoteDropIndex(order, draggedIds, targetId, edge);
	if (index === null) return null;

	const draggedInOrder = order.filter(id => draggedIds.includes(id));
	const remaining = order.filter(id => !draggedIds.includes(id));
	const anchor = index < order.length ? order[index] : null;
	const anchorIndex = anchor ? remaining.indexOf(anchor) : remaining.length;
	return [
		...remaining.slice(0, anchorIndex),
		...draggedInOrder,
		...remaining.slice(anchorIndex),
	];
};

describe('sidebarNoteOrder', () => {
	test('lists notes in folder and selection order', () => {
		const listItems: ListItem[] = [
			makeNoteItem('a'),
			{ kind: ListItemType.Spacer, key: 'spacer', label: '', depth: 1, hasChildren: false },
			makeNoteItem('b'),
			makeNoteItem('c', 'other-folder'),
		];

		expect(getNoteIdsInFolder(listItems, 'folder')).toEqual(['a', 'b']);
		expect(getOrderedDraggedNoteIds(listItems, ['b', 'a'])).toEqual(['a', 'b']);
		expect(getOrderedDraggedNoteIds(listItems, ['c', 'missing'])).toEqual(['c', 'missing']);
	});

	test.each([
		{ dragged: ['a'], target: 'b', edge: 'before', expected: null },
		{ dragged: ['a'], target: 'b', edge: 'after', expected: ['b', 'a', 'c', 'd'] },
		{ dragged: ['a'], target: 'c', edge: 'after', expected: ['b', 'c', 'a', 'd'] },
		{ dragged: ['a'], target: 'd', edge: 'after', expected: ['b', 'c', 'd', 'a'] },
		{ dragged: ['d'], target: 'a', edge: 'before', expected: ['d', 'a', 'b', 'c'] },
		{ dragged: ['b', 'c'], target: 'a', edge: 'before', expected: ['b', 'c', 'a', 'd'] },
		{ dragged: ['b', 'c'], target: 'a', edge: 'after', expected: null },
		{ dragged: ['b', 'c'], target: 'd', edge: 'after', expected: ['a', 'd', 'b', 'c'] },
		{ dragged: ['a', 'c'], target: 'd', edge: 'after', expected: ['b', 'd', 'a', 'c'] },
		{ dragged: ['b', 'd'], target: 'a', edge: 'after', expected: ['a', 'b', 'd', 'c'] },
		{ dragged: ['c', 'a'], target: 'd', edge: 'after', expected: ['b', 'd', 'a', 'c'] },
		{ dragged: ['a', 'b', 'c', 'd'], target: 'b', edge: 'after', expected: null },
	] as { dragged: string[]; target: string; edge: NoteDropEdge; expected: string[]|null }[])('moves $dragged relative to $target $edge', ({ dragged, target, edge, expected }) => {
		expect(getResultingOrder(['a', 'b', 'c', 'd'], dragged, target, edge)).toEqual(expected);
	});

	test('ignores a drop onto a dragged note', () => {
		expect(getNoteDropIndex(['a', 'b', 'c'], ['b', 'c'], 'b', 'before')).toBeNull();
	});

	test('returns the target folder and insertion index', () => {
		const listItems: ListItem[] = [
			makeNoteItem('a', 'one'),
			makeNoteItem('b', 'one'),
			makeNoteItem('c', 'two'),
		];

		expect(getNoteDropPosition(listItems, ['a'], 'b', 'after')).toEqual({
			folderId: 'one',
			targetNoteId: 'b',
			edge: 'after',
			index: 2,
		});
		expect(getNoteDropPosition(listItems, ['a'], 'c', 'after')).toBeNull();
	});

	test('can return a no-op drop position when requested', () => {
		const listItems: ListItem[] = [makeNoteItem('a'), makeNoteItem('b'), makeNoteItem('c')];

		expect(getNoteDropPosition(listItems, ['a'], 'b', 'before')).toBeNull();
		expect(getNoteDropPosition(listItems, ['a'], 'b', 'before', { allowNoOp: true })).toEqual({
			folderId: 'folder',
			targetNoteId: 'b',
			edge: 'before',
			index: 1,
			noOp: true,
		});
	});

	test('does not allow dropping across todo groups when uncompleted todos are on top', () => {
		const listItems: ListItem[] = [
			makeNoteItem('t1', 'folder', { is_todo: 1, todo_completed: 0 }),
			makeNoteItem('t2', 'folder', { is_todo: 1, todo_completed: 0 }),
			makeNoteItem('n1', 'folder', { is_todo: 0 }),
			makeNoteItem('n2', 'folder', { is_todo: 0 }),
		];
		const options = { uncompletedTodosOnTop: true };

		expect(getNoteDropPosition(listItems, ['n1'], 't2', 'before', options)).toBeNull();
		expect(getNoteDropPosition(listItems, ['t1'], 'n2', 'after', options)).toBeNull();
		expect(getNoteDropPosition(listItems, ['t1'], 't2', 'after', options)).toEqual({
			folderId: 'folder',
			targetNoteId: 't2',
			edge: 'after',
			index: 2,
		});
		expect(getNoteDropPosition(listItems, ['n1'], 'n2', 'after', options)).toEqual({
			folderId: 'folder',
			targetNoteId: 'n2',
			edge: 'after',
			index: 4,
		});
	});
});
