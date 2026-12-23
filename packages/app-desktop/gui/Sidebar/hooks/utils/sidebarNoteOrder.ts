import { ListItem, ListItemType, NoteListItem } from '../../types';

export type NoteDropEdge = 'before'|'after';

export interface NoteDropPosition {
	folderId: string;
	targetNoteId: string;
	edge: NoteDropEdge;
	index: number;
	noOp?: boolean;
}

export interface NoteDropOptions {
	uncompletedTodosOnTop?: boolean;
	allowNoOp?: boolean;
}

export const getNoteIdsInFolder = (listItems: ListItem[], folderId: string) => {
	return listItems
		.filter((item): item is NoteListItem => item.kind === ListItemType.Note && item.folderId === folderId)
		.map(item => item.note.id);
};

export const getOrderedDraggedNoteIds = (listItems: ListItem[], noteIds: string[]) => {
	const selectedIds = new Set(noteIds);
	const output = listItems
		.filter((item): item is NoteListItem => item.kind === ListItemType.Note && selectedIds.has(item.note.id))
		.map(item => item.note.id);

	for (const noteId of noteIds) {
		if (!output.includes(noteId)) output.push(noteId);
	}

	return output;
};

const getNoteDropIndexInfo = (orderedNoteIds: string[], draggedNoteIds: string[], targetNoteId: string, edge: NoteDropEdge) => {
	const draggedIds = new Set(draggedNoteIds);
	if (!draggedIds.size || draggedIds.has(targetNoteId)) return null;
	if (!orderedNoteIds.includes(targetNoteId)) return null;

	const draggedInFolderOrder = orderedNoteIds.filter(id => draggedIds.has(id));
	const draggedOtherIds = draggedNoteIds.filter(id => !orderedNoteIds.includes(id));
	const draggedBlock = [...draggedInFolderOrder, ...draggedOtherIds];
	const remainingNoteIds = orderedNoteIds.filter(id => !draggedIds.has(id));
	const targetIndex = remainingNoteIds.indexOf(targetNoteId);
	const insertionIndex = targetIndex + (edge === 'after' ? 1 : 0);
	const proposedOrder = [
		...remainingNoteIds.slice(0, insertionIndex),
		...draggedBlock,
		...remainingNoteIds.slice(insertionIndex),
	];

	const isNoOp = proposedOrder.length === orderedNoteIds.length
		&& proposedOrder.every((id, index) => id === orderedNoteIds[index]);

	const index = insertionIndex === remainingNoteIds.length
		? orderedNoteIds.length
		: orderedNoteIds.indexOf(remainingNoteIds[insertionIndex]);

	return { index, noOp: isNoOp };
};

export const getNoteDropIndex = (orderedNoteIds: string[], draggedNoteIds: string[], targetNoteId: string, edge: NoteDropEdge) => {
	const info = getNoteDropIndexInfo(orderedNoteIds, draggedNoteIds, targetNoteId, edge);
	if (!info || info.noOp) return null;
	return info.index;
};

const isUncompletedTodo = (item: NoteListItem) => !!item.note.is_todo && !item.note.todo_completed;

export const getNoteDropPosition = (
	listItems: ListItem[],
	draggedNoteIds: string[],
	targetNoteId: string,
	edge: NoteDropEdge,
	options: NoteDropOptions = {},
): NoteDropPosition|null => {
	const targetItem = listItems.find((item): item is NoteListItem => item.kind === ListItemType.Note && item.note.id === targetNoteId);
	if (!targetItem) return null;

	const draggedNoteIdsSet = new Set(draggedNoteIds);
	const draggedItems = listItems.filter((item): item is NoteListItem => item.kind === ListItemType.Note && draggedNoteIdsSet.has(item.note.id));
	if (draggedItems.some(item => item.folderId !== targetItem.folderId)) return null;

	// insertNotesAt only reorders within the todo group of the first dragged note,
	// so a drop into another group would land somewhere other than the indicator.
	if (options.uncompletedTodosOnTop) {
		const firstDraggedItem = draggedItems.find(item => item.note.id === draggedNoteIds[0]);
		if (!firstDraggedItem || isUncompletedTodo(firstDraggedItem) !== isUncompletedTodo(targetItem)) return null;
	}

	const orderedNoteIds = getNoteIdsInFolder(listItems, targetItem.folderId);
	const info = getNoteDropIndexInfo(orderedNoteIds, draggedNoteIds, targetNoteId, edge);
	if (!info || (info.noOp && !options.allowNoOp)) return null;

	return {
		folderId: targetItem.folderId,
		targetNoteId,
		edge,
		index: info.index,
		...(info.noOp ? { noOp: true } : {}),
	};
};
