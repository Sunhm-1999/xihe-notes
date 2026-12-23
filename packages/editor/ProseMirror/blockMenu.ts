import { Command, EditorState, TextSelection, Transaction } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { lift, setBlockType, wrapIn } from 'prosemirror-commands';
import { liftListItem } from 'prosemirror-schema-list';
import { Node } from 'prosemirror-model';
import schema from './schema';
import commands from './commands/commands';
import { EditorCommandType } from '../types';

export enum BlockMenuItem {
	Paragraph = 'paragraph',
	Heading1 = 'heading1',
	Heading2 = 'heading2',
	Heading3 = 'heading3',
	BulletList = 'bulletList',
	OrderedList = 'orderedList',
	CheckList = 'checkList',
	Blockquote = 'blockquote',
	CodeBlock = 'codeBlock',
	HorizontalRule = 'horizontalRule',
}

export interface ActiveTopLevelBlock {
	from: number;
	to: number;
	node: Node;
}

export const getActiveTopLevelBlock = (state: EditorState): ActiveTopLevelBlock|null => {
	const selection = state.selection;
	const $from = selection.$from;

	if ($from.depth === 0) {
		const node = state.doc.nodeAt(selection.from);
		if (!node) return null;
		return { from: selection.from, to: selection.from + node.nodeSize, node };
	}

	const node = $from.node(1);
	if (!node.isBlock) return null;
	return { from: $from.before(1), to: $from.after(1), node };
};

const paragraphCommand: Command = (state, dispatch, view) => {
	const currentBlock = getActiveTopLevelBlock(state)?.node;
	if (currentBlock?.type === schema.nodes.bullet_list || currentBlock?.type === schema.nodes.ordered_list) {
		return liftListItem(schema.nodes.list_item)(state, dispatch, view);
	}
	if (currentBlock?.type === schema.nodes.task_list) {
		return liftListItem(schema.nodes.task_list_item)(state, dispatch, view);
	}
	if (currentBlock?.type === schema.nodes.blockquote) {
		return lift(state, dispatch);
	}
	return setBlockType(schema.nodes.paragraph)(state, dispatch, view);
};

const headingCommand = (level: number): Command => {
	return setBlockType(schema.nodes.heading, { level });
};

const withLiftOutOfList = (command: Command): Command => {
	return (state, dispatch, view) => {
		let currentState = state;
		const liftTransactions: Transaction[] = [];

		while (liftTransactions.length < 20) {
			const topLevelBlock = getActiveTopLevelBlock(currentState)?.node;
			let listItemType: typeof schema.nodes.list_item|null = null;
			if (topLevelBlock?.type === schema.nodes.bullet_list || topLevelBlock?.type === schema.nodes.ordered_list) {
				listItemType = schema.nodes.list_item;
			} else if (topLevelBlock?.type === schema.nodes.task_list) {
				listItemType = schema.nodes.task_list_item;
			}
			if (!listItemType) break;

			let liftTransaction: Transaction|null = null;
			const lifted = liftListItem(listItemType)(currentState, transaction => {
				liftTransaction = transaction;
			}, view);
			if (!lifted || !liftTransaction) break;
			liftTransactions.push(liftTransaction);
			currentState = currentState.apply(liftTransaction);
		}

		if (liftTransactions.length === 0) return command(state, dispatch, view);

		let convertedTransaction: Transaction|null = null;
		const converted = command(currentState, transaction => {
			convertedTransaction = transaction;
		}, view);
		if (!converted || !convertedTransaction) return false;

		if (dispatch) {
			for (const transaction of liftTransactions) dispatch(transaction);
			dispatch(convertedTransaction);
		}
		return true;
	};
};

const singleBlockTypeCommand = (item: BlockMenuItem): Command => {
	switch (item) {
	case BlockMenuItem.Paragraph:
		return paragraphCommand;
	case BlockMenuItem.Heading1:
		return headingCommand(1);
	case BlockMenuItem.Heading2:
		return headingCommand(2);
	case BlockMenuItem.Heading3:
		return headingCommand(3);
	case BlockMenuItem.CodeBlock:
		return setBlockType(schema.nodes.pre_block, { language: '' });
	case BlockMenuItem.Blockquote: {
		const wrap = wrapIn(schema.nodes.blockquote);
		return (state, dispatch, view) => {
			if (getActiveTopLevelBlock(state)?.node.type === schema.nodes.blockquote) {
				return lift(state, dispatch);
			}
			return wrap(state, dispatch, view);
		};
	}
	default:
		return null;
	}
};

const listCommands: Partial<Record<BlockMenuItem, Command>> = {
	[BlockMenuItem.BulletList]: commands[EditorCommandType.ToggleBulletedList],
	[BlockMenuItem.OrderedList]: commands[EditorCommandType.ToggleNumberedList],
	[BlockMenuItem.CheckList]: commands[EditorCommandType.ToggleCheckList],
};

const insertHorizontalRule: Command = (state, dispatch) => {
	const block = getActiveTopLevelBlock(state);
	if (!block) return false;
	if (!dispatch) return true;

	const rulePosition = block.to;
	const transaction = state.tr.insert(rulePosition, schema.nodes.horizontal_rule.create());

	const nextNode = transaction.doc.nodeAt(rulePosition + 1);
	if (nextNode?.type === schema.nodes.paragraph) {
		transaction.setSelection(TextSelection.create(transaction.doc, rulePosition + 2));
	} else {
		transaction.insert(rulePosition + 1, schema.nodes.paragraph.create());
		transaction.setSelection(TextSelection.create(transaction.doc, rulePosition + 2));
	}

	dispatch(transaction.scrollIntoView());
	return true;
};

const getCommand = (item: BlockMenuItem): Command|null => {
	if (item === BlockMenuItem.HorizontalRule) return insertHorizontalRule;
	if (listCommands[item]) return listCommands[item];

	const command = singleBlockTypeCommand(item);
	if (!command || item === BlockMenuItem.Paragraph) return command;
	return withLiftOutOfList(command);
};

export const applyBlockMenuItem = (view: EditorView, item: BlockMenuItem) => {
	const command = getCommand(item);
	if (!command) return false;
	return command(view.state, view.dispatch, view);
};
