import * as React from 'react';
import { DragEventHandler, useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import Note from '@joplin/lib/models/Note';
import Folder from '@joplin/lib/models/Folder';
import moveItemsToFolder from '@joplin/lib/models/utils/onFolderDrop';
import { getTrashFolderId } from '@joplin/lib/services/trash';
import shim from '@joplin/lib/shim';
import Logger from '@joplin/utils/Logger';
import { ListItem, ListItemType, NoteListItem } from '../types';
import { _ } from '@joplin/lib/locale';
import { getNoteDropPosition, getOrderedDraggedNoteIds, NoteDropEdge, NoteDropPosition } from './utils/sidebarNoteOrder';

const logger = Logger.create('useSidebarDragAndDrop');

const AUTO_SCROLL_EDGE = 28;
const AUTO_SCROLL_MIN_SPEED = 120;
const AUTO_SCROLL_MAX_SPEED = 480;
const AUTO_SCROLL_DELAY_MS = 140;
const AUTO_SCROLL_RAMP_MS = 160;
const DROP_EDGE_HYSTERESIS = 4;

export type SidebarDropTarget = (NoteDropPosition & { kind: 'note' }) | { kind: 'folder'; folderId: string };
export type SidebarDragKind = 'note'|'folder';

export interface SidebarDragState {
	kind: SidebarDragKind;
	itemIds: string[];
	target: SidebarDropTarget|null;
}

interface DragSession {
	kind: SidebarDragKind;
	itemIds: string[];
	sourceFolderId: string;
	target: SidebarDropTarget|null;
	pointerX: number;
	pointerY: number;
	autoScrollStartedAt: number|null;
}

interface Props {
	listItems: ListItem[];
	containerRef: React.RefObject<HTMLDivElement>;
	selectedIndexes: number[];
	selectedNoteIds: string[];
	rootFolderId: string;
	notesSortOrderField: string;
	uncompletedTodosOnTop: boolean;
	showCompletedTodos: boolean;
	onNotesReordered: (folderId: string)=> void;
}

const getDropTargetKey = (target: SidebarDropTarget|null) => {
	if (!target) return '';
	if (target.kind === 'folder') return `folder:${target.folderId}`;
	return `note:${target.folderId}:${target.targetNoteId}:${target.edge}:${target.index}`;
};

const setDragPreview = (dataTransfer: DataTransfer, row: HTMLElement, count: number) => {
	try {
		const preview = row.cloneNode(true) as HTMLElement;
		preview.classList.add('sidebar-drag-preview');
		preview.removeAttribute('id');
		preview.setAttribute('aria-hidden', 'true');
		for (const element of preview.querySelectorAll('[id]')) element.removeAttribute('id');
		for (const element of preview.querySelectorAll('[draggable]')) element.removeAttribute('draggable');
		preview.style.width = `${row.getBoundingClientRect().width}px`;

		if (count > 1) {
			const countLabel = document.createElement('span');
			countLabel.className = 'sidebar-drag-count';
			countLabel.textContent = count.toString();
			preview.appendChild(countLabel);
		}

		document.body.appendChild(preview);
		dataTransfer.setDragImage(preview, 24, row.offsetHeight / 2);
		window.setTimeout(() => preview.remove(), 0);
	} catch (error) {
		logger.warn('Could not create drag preview:', error);
		dataTransfer.setDragImage(new Image(), 1, 1);
	}
};

const useSidebarDragAndDrop = (props: Props) => {
	const [dragState, setDragState] = useState<SidebarDragState|null>(null);
	const dragRef = useRef<DragSession|null>(null);
	const autoScrollRef = useRef<number|null>(null);
	const lastFlushedTargetKeyRef = useRef('');
	const sortHintShownRef = useRef(false);
	const propsRef = useRef(props);
	propsRef.current = props;

	useEffect(() => {
		if (props.notesSortOrderField === 'order') sortHintShownRef.current = false;
	}, [props.notesSortOrderField]);

	const updateTarget = useCallback((session: DragSession, target: SidebarDropTarget|null, forceRender = false) => {
		const targetKey = getDropTargetKey(target);
		if (forceRender && targetKey === lastFlushedTargetKeyRef.current) return;
		if (!forceRender && getDropTargetKey(session.target) === targetKey) return;
		session.target = target;
		const nextState = { kind: session.kind, itemIds: session.itemIds, target };
		if (forceRender) {
			lastFlushedTargetKeyRef.current = targetKey;
			flushSync(() => setDragState(nextState));
		} else {
			setDragState(nextState);
		}
	}, []);

	const getDropTargetAt = useCallback((clientX: number, clientY: number, session: DragSession): SidebarDropTarget|null => {
		const { listItems, containerRef, notesSortOrderField, uncompletedTodosOnTop } = propsRef.current;
		const container = containerRef.current;
		const element = document.elementFromPoint(clientX, clientY);
		const row = element?.closest<HTMLElement>('.list-item-wrapper');
		if (!row || !container?.contains(row)) return null;

		const index = Number(row.getAttribute('data-index'));
		const item = listItems[index];
		if (!item) return null;

		if (item.kind === ListItemType.Folder) {
			const folderId = item.folder.id;
			if (session.kind === 'folder' && session.itemIds.includes(folderId)) return null;
			return { kind: 'folder', folderId };
		}

		if (item.kind !== ListItemType.Note) {
			const isBelowNotes = item.kind === ListItemType.Spacer || item.kind === ListItemType.Header;
			if (isBelowNotes && session.kind === 'note' && session.sourceFolderId && notesSortOrderField === 'order') {
				let lastNoteIndex = -1;
				for (let i = listItems.length - 1; i >= 0; i--) {
					const listItem = listItems[i];
					if (listItem.kind === ListItemType.Note && listItem.folderId === session.sourceFolderId) {
						lastNoteIndex = i;
						break;
					}
				}
				if (lastNoteIndex >= 0 && index > lastNoteIndex) {
					const lastNote = listItems[lastNoteIndex] as NoteListItem;
					const position = getNoteDropPosition(listItems, session.itemIds, lastNote.note.id, 'after', {
						uncompletedTodosOnTop,
						allowNoOp: true,
					});
					if (position) return { kind: 'note', ...position };
				}
			}
			return null;
		}
		if (session.kind !== 'note' || notesSortOrderField !== 'order') return null;
		if (item.folderId !== session.sourceFolderId || item.folderId === getTrashFolderId()) return null;

		const rect = row.getBoundingClientRect();
		const midpoint = rect.top + rect.height / 2;
		let edge: NoteDropEdge = clientY < midpoint ? 'before' : 'after';
		const previousTarget = session.target;
		if (previousTarget?.kind === 'note' && previousTarget.targetNoteId === item.note.id && Math.abs(clientY - midpoint) < DROP_EDGE_HYSTERESIS) {
			edge = previousTarget.edge;
		}
		const position = getNoteDropPosition(listItems, session.itemIds, item.note.id, edge, {
			uncompletedTodosOnTop,
			allowNoOp: true,
		});
		if (!position) return null;

		return { kind: 'note', ...position };
	}, []);

	const stopAutoScroll = useCallback(() => {
		if (autoScrollRef.current !== null) {
			window.cancelAnimationFrame(autoScrollRef.current);
			autoScrollRef.current = null;
		}
	}, []);

	const startAutoScroll = useCallback(() => {
		if (autoScrollRef.current !== null) return;

		let lastTickTime = performance.now();
		let scrollRemainder = 0;
		const tick = () => {
			const session = dragRef.current;
			if (!session) {
				autoScrollRef.current = null;
				return;
			}

			const now = performance.now();
			const elapsed = Math.min(now - lastTickTime, 100) / 1000;
			lastTickTime = now;
			const container = propsRef.current.containerRef.current?.querySelector<HTMLElement>('.item-list');
			if (container) {
				const rect = container.getBoundingClientRect();
				const pointerX = session.pointerX;
				const pointerY = session.pointerY;
				const inContainer = pointerX >= rect.left && pointerX <= rect.right && pointerY >= rect.top && pointerY <= rect.bottom;

				if (inContainer) {
					let scrollSpeed = 0;
					if (pointerY < rect.top + AUTO_SCROLL_EDGE) {
						scrollSpeed = -Math.ceil(((rect.top + AUTO_SCROLL_EDGE - pointerY) / AUTO_SCROLL_EDGE) * (AUTO_SCROLL_MAX_SPEED - AUTO_SCROLL_MIN_SPEED) + AUTO_SCROLL_MIN_SPEED);
					} else if (pointerY > rect.bottom - AUTO_SCROLL_EDGE) {
						scrollSpeed = Math.ceil(((pointerY - (rect.bottom - AUTO_SCROLL_EDGE)) / AUTO_SCROLL_EDGE) * (AUTO_SCROLL_MAX_SPEED - AUTO_SCROLL_MIN_SPEED) + AUTO_SCROLL_MIN_SPEED);
					}

					if (scrollSpeed) {
						if (session.autoScrollStartedAt === null) session.autoScrollStartedAt = now;
						const timeInZone = now - session.autoScrollStartedAt;
						const ramp = Math.min(1, Math.max(0, (timeInZone - AUTO_SCROLL_DELAY_MS) / AUTO_SCROLL_RAMP_MS));
						scrollSpeed = Math.ceil(scrollSpeed * ramp);
					} else {
						session.autoScrollStartedAt = null;
						scrollRemainder = 0;
					}

					if (scrollSpeed) {
						if (scrollSpeed * scrollRemainder < 0) scrollRemainder = 0;
						scrollRemainder += scrollSpeed * elapsed;
						const scrollPixels = Math.trunc(scrollRemainder);
						if (scrollPixels) {
							scrollRemainder -= scrollPixels;
							const previousScrollTop = container.scrollTop;
							const maxScrollTop = container.scrollHeight - container.clientHeight;
							container.scrollTop = Math.max(0, Math.min(maxScrollTop, previousScrollTop + scrollPixels));
						}
						const autoScrollTarget = getDropTargetAt(pointerX, pointerY, session);
						// React defers updates while a native drag is active, so render the new target immediately.
						updateTarget(session, autoScrollTarget, true);
					} else {
						scrollRemainder = 0;
					}
				} else {
					scrollRemainder = 0;
					session.autoScrollStartedAt = null;
				}
			}

			autoScrollRef.current = window.requestAnimationFrame(tick);
		};

		autoScrollRef.current = window.requestAnimationFrame(tick);
	}, [getDropTargetAt, updateTarget]);

	const startDrag = useCallback((kind: SidebarDragKind, itemIds: string[], sourceFolderId: string, event: React.DragEvent<HTMLElement>) => {
		const dataTransfer = event.dataTransfer;
		if (!itemIds.length || !dataTransfer) {
			event.preventDefault();
			return;
		}

		stopAutoScroll();
		dataTransfer.clearData();
		dataTransfer.effectAllowed = 'move';
		dataTransfer.setData(kind === 'note' ? 'text/x-jop-note-ids' : 'text/x-jop-folder-ids', JSON.stringify(itemIds));
		setDragPreview(dataTransfer, event.currentTarget, itemIds.length);

		dragRef.current = {
			kind,
			itemIds,
			sourceFolderId,
			target: null,
			pointerX: event.clientX,
			pointerY: event.clientY,
			autoScrollStartedAt: null,
		};
		lastFlushedTargetKeyRef.current = '';
		setDragState({ kind, itemIds, target: null });
		startAutoScroll();
	}, [startAutoScroll, stopAutoScroll]);

	const onNoteDragStart_ = useCallback<DragEventHandler<HTMLElement>>(event => {
		const latest = propsRef.current;
		const noteId = event.currentTarget.getAttribute('data-id');
		if (!noteId) return;

		const sourceItem = latest.listItems.find((item): item is NoteListItem => item.kind === ListItemType.Note && item.note.id === noteId);
		if (!sourceItem) return;

		if (latest.notesSortOrderField !== 'order' && !sortHintShownRef.current) {
			sortHintShownRef.current = true;
			void shim.showToast(_('To reorder notes, switch "Sort notes by" to "Custom order".'));
		}

		const selectedNoteIds = latest.selectedNoteIds.includes(noteId) ? latest.selectedNoteIds : [noteId];
		const itemIds = getOrderedDraggedNoteIds(latest.listItems, selectedNoteIds);
		const sourceFolderId = sourceItem.folderId === getTrashFolderId() ? '' : sourceItem.folderId;
		startDrag('note', itemIds, sourceFolderId, event);
	}, [startDrag]);

	const onFolderDragStart_ = useCallback<DragEventHandler<HTMLElement>>(event => {
		const latest = propsRef.current;
		const folderId = event.currentTarget.getAttribute('data-folder-id');
		if (!folderId) return;

		const selectedFolderIds = latest.selectedIndexes
			.map(index => latest.listItems[index])
			.filter(item => item.kind === ListItemType.Folder)
			.map(item => item.folder.id);
		const draggableFolderIds = selectedFolderIds.filter(id => {
			return id !== latest.rootFolderId && id !== getTrashFolderId() && id !== Folder.conflictFolderId();
		});
		const itemIds = draggableFolderIds.includes(folderId) ? draggableFolderIds : [folderId];
		startDrag('folder', itemIds, '', event);
	}, [startDrag]);

	const finishDrag = useCallback(() => {
		dragRef.current = null;
		lastFlushedTargetKeyRef.current = '';
		stopAutoScroll();
		setDragState(null);
	}, [stopAutoScroll]);

	const applyDrop = useCallback(async (session: DragSession, target: SidebarDropTarget) => {
		const latest = propsRef.current;
		try {
			if (target.kind === 'folder') {
				await moveItemsToFolder(session.kind === 'note' ? session.itemIds : [], session.kind === 'folder' ? session.itemIds : [], target.folderId);
			} else if (session.kind === 'note' && !target.noOp) {
				await Note.insertNotesAt(target.folderId, session.itemIds, target.index, latest.uncompletedTodosOnTop, latest.showCompletedTodos);
				latest.onNotesReordered(target.folderId);
			}
		} catch (error) {
			logger.error(error);
			await shim.showErrorDialog(error.message);
		}
	}, []);

	useEffect(() => {
		const onDragOver = (event: DragEvent) => {
			const session = dragRef.current;
			if (!session || !event.dataTransfer) return;

			session.pointerX = event.clientX;
			session.pointerY = event.clientY;
			const target = getDropTargetAt(event.clientX, event.clientY, session);
			if (target) {
				event.preventDefault();
				event.dataTransfer.dropEffect = 'move';
			}
			updateTarget(session, target);
		};

		const onDrop = (event: DragEvent) => {
			const session = dragRef.current;
			if (!session) return;

			session.pointerX = event.clientX;
			session.pointerY = event.clientY;
			const target = getDropTargetAt(event.clientX, event.clientY, session);
			if (!target) return;

			event.preventDefault();
			finishDrag();
			void applyDrop(session, target);
		};

		document.addEventListener('dragover', onDragOver, true);
		document.addEventListener('drop', onDrop, true);
		document.addEventListener('dragend', finishDrag, true);
		return () => {
			document.removeEventListener('dragover', onDragOver, true);
			document.removeEventListener('drop', onDrop, true);
			document.removeEventListener('dragend', finishDrag, true);
		};
	}, [applyDrop, finishDrag, getDropTargetAt, updateTarget]);

	useEffect(() => stopAutoScroll, [stopAutoScroll]);

	return {
		dragState,
		onNoteDragStart_,
		onFolderDragStart_,
	};
};

export default useSidebarDragAndDrop;
