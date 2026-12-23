import * as React from 'react';
import { ForwardedRef, forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import createEditor, { ProseMirrorControl } from '@joplin/editor/ProseMirror/createEditor';
import { OnCreateCodeEditor } from '@joplin/editor/ProseMirror/types';
import { EditorEvent, EditorEventType } from '@joplin/editor/events';
import { EditorCommandType, EditorKeymap, EditorLanguageType, EditorSettings } from '@joplin/editor/types';
import { applyBlockMenuItem, BlockMenuItem, getActiveTopLevelBlock } from '@joplin/editor/ProseMirror/blockMenu';
import { themeStyle } from '@joplin/lib/theme';
import { _ } from '@joplin/lib/locale';
import { blur, focus } from '@joplin/lib/utils/focusHandler';
import Setting from '@joplin/lib/models/Setting';
import shim from '@joplin/lib/shim';
import { webUtils } from 'electron';
import { MarkupLanguage } from '@joplin/renderer';
import CommandService from '@joplin/lib/services/CommandService';
import Logger from '@joplin/utils/Logger';
import { commandAttachFileToBody, getResourceFromClipboardImage } from '../../utils/resourceHandling';
import dialogs from '../../../dialogs';
import { NoteBodyEditorProps, NoteBodyEditorRef, ScrollOptions, ScrollOptionTypes } from '../../utils/types';
import joplinCommandToProseMirrorCommand from './utils/commands';
import createRendererControl from './utils/rendererControl';

const logger = Logger.create('ProseMirror');

interface BlockMenuAnchor {
	top: number;
	left: number;
}

const createSourceCodeEditor: OnCreateCodeEditor = (parent, _language, onChange) => {
	const textarea = document.createElement('textarea');
	textarea.className = 'joplin-prosemirror-source-editor';
	textarea.spellcheck = false;
	parent.appendChild(textarea);

	const onInput = () => onChange(textarea.value);
	textarea.addEventListener('input', onInput);

	return {
		focus: () => focus('ProseMirror::sourceEditor', textarea),
		remove: () => {
			textarea.removeEventListener('input', onInput);
			textarea.remove();
		},
		updateBody: (newValue: string) => {
			textarea.value = newValue;
		},
		select: (from: number, to: number) => {
			textarea.setSelectionRange(from, to);
		},
	};
};

const useEditorSettings = (props: NoteBodyEditorProps) => {
	return useMemo((): EditorSettings => {
		const theme = themeStyle(props.themeId);
		return {
			language: props.contentMarkupLanguage === MarkupLanguage.Html ? EditorLanguageType.Html : EditorLanguageType.Markdown,
			readOnly: props.disabled,
			markdownMarkEnabled: Setting.value('markdown.plugin.mark'),
			markdownInsertEnabled: Setting.value('markdown.plugin.insert'),
			katexEnabled: props.mathEnabled,
			useExternalSearch: false,
			automatchBraces: Setting.value('editor.autoMatchingBraces'),
			autocompleteMarkup: Setting.value('editor.autocompleteMarkup'),
			ignoreModifiers: true,
			tabMovesFocus: props.tabMovesFocus,
			inlineRenderingEnabled: Setting.value('editor.inlineRendering'),
			tableEditingEnabled: Setting.value('editor.tableEditing'),
			highlightActiveLine: false,
			imageRenderingEnabled: Setting.value('editor.imageRendering'),
			keymap: EditorKeymap.Default,
			preferMacShortcuts: shim.isMac(),
			themeData: {
				...theme,
				themeId: props.themeId,
				fontFamily: props.baseFontFamily,
				fontSize: props.fontSize,
				fontSizeUnits: 'px',
				monospaceFont: Setting.value('style.editor.monospaceFontFamily'),
				contentMaxWidth: props.contentMaxWidth || undefined,
				paddingBottom: 0,
			},
			indentWithTabs: true,
			editorLabel: _('Rich Text editor'),
		};
	}, [props.themeId, props.disabled, props.contentMarkupLanguage, props.mathEnabled, props.tabMovesFocus, props.baseFontFamily, props.fontSize, props.contentMaxWidth]);
};

const ProseMirror = (props: NoteBodyEditorProps, ref: ForwardedRef<NoteBodyEditorRef>) => {
	const mountRef = useRef<HTMLDivElement|null>(null);
	const innerRef = useRef<HTMLDivElement|null>(null);
	const scrollRef = useRef<HTMLDivElement|null>(null);
	const plusRef = useRef<HTMLButtonElement|null>(null);
	const controlRef = useRef<ProseMirrorControl|null>(null);
	const latestMarkupRef = useRef(props.content);
	const latestPropsRef = useRef(props);
	const pendingExternalContentRef = useRef<string|null>(null);
	const externalUpdateRunningRef = useRef(false);
	const [editorReady, setEditorReady] = useState(false);
	const [isEmpty, setIsEmpty] = useState(!props.content.trim());
	const [hasFocus, setHasFocus] = useState(false);
	const [menuOpen, setMenuOpen] = useState(false);
	const menuOpenRef = useRef(false);
	const [blockAnchor, setBlockAnchor] = useState<BlockMenuAnchor|null>(null);
	latestPropsRef.current = props;
	const menuItems = useMemo(() => [
		{ id: BlockMenuItem.Paragraph, label: _('Paragraph') },
		{ id: BlockMenuItem.Heading1, label: 'H1' },
		{ id: BlockMenuItem.Heading2, label: 'H2' },
		{ id: BlockMenuItem.Heading3, label: 'H3' },
		{ id: BlockMenuItem.BulletList, label: _('Bulleted List') },
		{ id: BlockMenuItem.OrderedList, label: _('Numbered List') },
		{ id: BlockMenuItem.CheckList, label: _('To-do') },
		{ id: BlockMenuItem.Blockquote, label: _('Quote') },
		{ id: BlockMenuItem.CodeBlock, label: _('Code Block') },
		{ id: BlockMenuItem.HorizontalRule, label: _('Horizontal Rule') },
	] as const, []);

	const refreshBlockAnchor = useCallback(() => {
		const control = controlRef.current;
		const inner = innerRef.current;
		if (!control || !inner) {
			setBlockAnchor(null);
			return;
		}

		const view = control.getView();
		const block = getActiveTopLevelBlock(view.state);
		if (!block) {
			setBlockAnchor(null);
			return;
		}

		const nodeDom = view.nodeDOM(block.from);
		const blockElement = nodeDom instanceof HTMLElement ? nodeDom : nodeDom?.parentElement;
		if (!blockElement) {
			setBlockAnchor(null);
			return;
		}

		const blockRect = blockElement.getBoundingClientRect();
		const innerRect = inner.getBoundingClientRect();
		setBlockAnchor({
			top: Math.round(blockRect.top - innerRect.top) + 3,
			left: Math.max(0, Math.round(blockRect.left - innerRect.left) - 29),
		});
	}, []);

	const closeMenu = useCallback((focusEditor: boolean) => {
		menuOpenRef.current = false;
		setMenuOpen(false);
		if (focusEditor && controlRef.current) focus('ProseMirror::closeMenu', controlRef.current.getView().dom);
	}, []);

	const flushExternalContent = useCallback(() => {
		if (externalUpdateRunningRef.current) return;
		externalUpdateRunningRef.current = true;
		void (async () => {
			try {
				while (pendingExternalContentRef.current !== null) {
					const nextContent = pendingExternalContentRef.current;
					pendingExternalContentRef.current = null;
					const control = controlRef.current;
					if (!control) break;
					await control.updateBody(nextContent);
				}
			} catch (error) {
				logger.error('Could not apply an external note update', error);
			} finally {
				externalUpdateRunningRef.current = false;
			}

			if (controlRef.current) {
				refreshBlockAnchor();
				latestPropsRef.current.onMessage({ channel: 'noteRenderComplete' });
			}
		})();
	}, [refreshBlockAnchor]);

	const promptForLink = useCallback(async () => {
		const control = controlRef.current;
		if (!control) return;
		const view = control.getView();
		const { from, to } = view.state.selection;
		const selectedText = view.state.doc.textBetween(from, to, '\n');
		let existingLinkText = '';
		if (!selectedText) {
			const selection = view.dom.ownerDocument.getSelection();
			const anchor = selection?.anchorNode;
			const anchorElement = anchor instanceof Element ? anchor : anchor?.parentElement;
			existingLinkText = anchorElement?.closest('a')?.textContent ?? '';
		}
		const url = await dialogs.prompt(_('Insert Hyperlink'));
		if (url) {
			control.updateLink(selectedText || existingLinkText || url, url);
			refreshBlockAnchor();
		}
		focus('ProseMirror::promptForLink', view.dom);
	}, [refreshBlockAnchor]);

	const onEditorEvent = useCallback((event: EditorEvent) => {
		const currentProps = latestPropsRef.current;
		if (event.kind === EditorEventType.Change) {
			latestMarkupRef.current = event.value;
			setIsEmpty(!event.value.trim());
			currentProps.onChange({ changeId: null, content: event.value });
			if (menuOpenRef.current) closeMenu(false);
		} else if (event.kind === EditorEventType.SelectionRangeChange) {
			currentProps.onCursorMotion({ markdown: event.from });
		} else if (event.kind === EditorEventType.FollowLink) {
			void CommandService.instance().execute('openItem', event.link);
		} else if (event.kind === EditorEventType.EditLink) {
			void promptForLink();
		} else if (event.kind === EditorEventType.UpdateSearchDialog) {
			if (event.searchState.dialogVisible !== currentProps.useLocalSearch) {
				currentProps.setShowLocalSearch(event.searchState.dialogVisible);
			}
		}

		if (event.kind === EditorEventType.Change || event.kind === EditorEventType.SelectionRangeChange) {
			refreshBlockAnchor();
		}
	}, [closeMenu, refreshBlockAnchor, promptForLink]);

	const settings = useEditorSettings(props);

	useEffect(() => {
		let disposed = false;
		const parent = mountRef.current;
		if (!parent) return () => {};

		const create = async () => {
			try {
				const initialText = latestPropsRef.current.content;
				const control = await createEditor(parent, {
					settings,
					initialText,
					initialNoteId: latestPropsRef.current.noteId,
					onLocalize: _,
					onPasteFile: async file => {
						const control = controlRef.current;
						if (!control) return;
						try {
							const filePath = webUtils.getPathForFile(file);
							const markdown = filePath
								? await commandAttachFileToBody('', [filePath], {
									markupLanguage: latestPropsRef.current.contentMarkupLanguage,
								})
								: await getResourceFromClipboardImage();
							if (markdown) control.insertText(markdown);
						} catch (error) {
							logger.error('Could not paste a file into the ProseMirror editor', error);
						}
					},
					onEvent: onEditorEvent,
					onLogMessage: message => logger.debug(message),
				}, createRendererControl(latestPropsRef), createSourceCodeEditor);

				if (disposed) {
					control.remove();
					return;
				}

				controlRef.current = control;
				let loadedText = initialText;
				while (!disposed && latestPropsRef.current.content !== loadedText) {
					loadedText = latestPropsRef.current.content;
					await control.updateBody(loadedText);
				}
				if (disposed) {
					control.remove();
					return;
				}
				latestMarkupRef.current = loadedText;
				setEditorReady(true);
				setIsEmpty(!latestPropsRef.current.content.trim());
				refreshBlockAnchor();
				latestPropsRef.current.onMessage({ channel: 'noteRenderComplete' });
			} catch (error) {
				logger.error('Could not create the ProseMirror editor', error);
			}
		};

		void create();

		return () => {
			disposed = true;
			const control = controlRef.current;
			controlRef.current = null;
			control?.remove();
		};
		// eslint-disable-next-line @seiyab/react-hooks/exhaustive-deps -- The editor is created once per note.
	}, []);

	useEffect(() => {
		const control = controlRef.current;
		if (!control) return;
		if (props.content === latestMarkupRef.current) return;
		latestMarkupRef.current = props.content;
		setIsEmpty(!props.content.trim());
		pendingExternalContentRef.current = props.content;
		flushExternalContent();
	}, [props.content, flushExternalContent]);

	useEffect(() => {
		if (!editorReady) return;
		void controlRef.current?.updateSettings(settings);
	}, [settings, editorReady]);

	useEffect(() => {
		if (!editorReady) return () => {};
		const dom = controlRef.current?.getView().dom;
		if (!dom) return () => {};
		const onFocus = () => setHasFocus(true);
		const onBlur = () => setHasFocus(false);
		dom.addEventListener('focus', onFocus);
		dom.addEventListener('blur', onBlur);
		setHasFocus(document.activeElement === dom);
		return () => {
			dom.removeEventListener('focus', onFocus);
			dom.removeEventListener('blur', onBlur);
		};
	}, [editorReady]);

	useEffect(() => {
		window.addEventListener('resize', refreshBlockAnchor);
		return () => window.removeEventListener('resize', refreshBlockAnchor);
	}, [refreshBlockAnchor]);

	useEffect(() => {
		if (!menuOpen) return () => {};
		const onPointerDown = (event: PointerEvent) => {
			const target = event.target as Node;
			if (plusRef.current?.contains(target)) return;
			if ((target as HTMLElement)?.closest?.('.note-editor-prosemirror-menu')) return;
			closeMenu(false);
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				event.preventDefault();
				closeMenu(true);
			}
		};
		document.addEventListener('pointerdown', onPointerDown, true);
		window.addEventListener('keydown', onKeyDown, true);
		return () => {
			document.removeEventListener('pointerdown', onPointerDown, true);
			window.removeEventListener('keydown', onKeyDown, true);
		};
	}, [menuOpen, closeMenu]);

	useImperativeHandle(ref, () => {
		return {
			content: () => controlRef.current?.getMarkup() ?? latestMarkupRef.current,
			blurEditor: () => {
				const active = document.activeElement;
				if (active instanceof HTMLElement) blur('ProseMirror::blurEditor', active);
			},
			resetScroll: () => {
				if (scrollRef.current) scrollRef.current.scrollTop = 0;
			},
			scrollTo: (options: ScrollOptions) => {
				const control = controlRef.current;
				if (!control) return;
				if (options.type === ScrollOptionTypes.Hash) {
					void control.execCommand(EditorCommandType.JumpToHash, options.value);
				} else if (options.type === ScrollOptionTypes.Percent) {
					const scroll = scrollRef.current;
					if (scroll) scroll.scrollTop = options.value * Math.max(0, scroll.scrollHeight - scroll.clientHeight);
				} else {
					throw new Error(`Unsupported scroll options: ${options.type}`);
				}
			},
			supportsCommand: (name: string) => {
				const control = controlRef.current;
				if (!control) return false;
				if (name === 'editor.focus' || name === 'insertText' || name === 'attachFile' || name === 'dropItems') return true;
				const mapped = joplinCommandToProseMirrorCommand(name);
				return !!mapped && !!control.supportsCommand(mapped);
			},
			execCommand: async (cmd) => {
				const control = controlRef.current;
				if (!control) return false;

				if (cmd.name === 'editor.focus') {
					focus('ProseMirror::execCommand', control.getView().dom);
					if (cmd.value?.moveCursorToStart) control.select(1, 1);
					return true;
				}
				if (cmd.name === 'insertText') {
					control.insertText(cmd.value ?? '');
					return true;
				}
				if (cmd.name === 'dropItems') {
					const value = cmd.value as { type: string; markdownTags?: string[]; paths?: string[]; createFileURL?: boolean; pos?: { clientX: number; clientY: number } };
					if (value?.pos) {
						const target = control.getView().posAtCoords({ left: value.pos.clientX, top: value.pos.clientY });
						if (target) control.select(target.pos, target.pos);
					}
					if (value?.type === 'notes') {
						control.insertText((value.markdownTags ?? []).join('\n'));
						return true;
					}
					if (value?.type === 'files') {
						const markdown = await commandAttachFileToBody('', value.paths ?? [], {
							createFileURL: !!value.createFileURL,
							markupLanguage: latestPropsRef.current.contentMarkupLanguage,
						});
						if (markdown) control.insertText(markdown);
						return true;
					}
					return false;
				}
				if (cmd.name === 'attachFile') {
					const body = control.getMarkup();
					const newBody = await commandAttachFileToBody(body, null, {
						position: body.length,
						markupLanguage: latestPropsRef.current.contentMarkupLanguage,
					});
					if (newBody && newBody !== body) {
						latestMarkupRef.current = newBody;
						await control.updateBody(newBody);
						latestPropsRef.current.onChange({ changeId: null, content: newBody });
					}
					return true;
				}

				const mapped = joplinCommandToProseMirrorCommand(cmd.name);
				if (mapped && control.supportsCommand(mapped)) {
					return control.execCommand(mapped, ...(cmd.args ?? []));
				}

				logger.warn('Unsupported command in ProseMirror editor', cmd.name);
				return false;
			},
		};
	}, []);

	const onPlusMouseDown = (event: React.MouseEvent) => {
		event.preventDefault();
	};
	const onPlusClick = () => {
		menuOpenRef.current = !menuOpenRef.current;
		setMenuOpen(menuOpenRef.current);
		refreshBlockAnchor();
	};
	const onMenuItemClick = (item: BlockMenuItem) => {
		const control = controlRef.current;
		closeMenu(false);
		if (!control) return;
		applyBlockMenuItem(control.getView(), item);
		focus('ProseMirror::menuItem', control.getView().dom);
		refreshBlockAnchor();
	};
	const onScroll = (event: React.UIEvent<HTMLDivElement>) => {
		const target = event.currentTarget;
		const maxScroll = target.scrollHeight - target.clientHeight;
		props.onScroll({ percent: maxScroll > 0 ? target.scrollTop / maxScroll : 0 });
	};
	const monospaceFont = Setting.value('style.editor.monospaceFontFamily');
	const editorStyle = {
		...props.style,
		'--jpm-font-monospace': `${monospaceFont ? `"${monospaceFont}", ` : ''}monospace`,
	} as React.CSSProperties;

	return (
		<div className="note-editor-prosemirror" style={editorStyle}>
			<div className="note-editor-prosemirror-scroll" ref={scrollRef} onScroll={onScroll}>
				<div className="note-editor-prosemirror-inner" ref={innerRef}>
					<div ref={mountRef} className="note-editor-prosemirror-mount"></div>
					{isEmpty && (
						<div className="note-editor-prosemirror-placeholder" aria-hidden="true">
							{`+ ${_('Add body')}`}
						</div>
					)}
					{blockAnchor && (hasFocus || menuOpen) && (
						<button
							ref={plusRef}
							type="button"
							className="note-editor-prosemirror-plus"
							style={blockAnchor}
							onMouseDown={onPlusMouseDown}
							onClick={onPlusClick}
							aria-label={_('Add body')}
							aria-haspopup="menu"
							aria-expanded={menuOpen}
							title={_('Add body')}
						>+</button>
					)}
					{menuOpen && blockAnchor && (
						<div
							className="note-editor-prosemirror-menu"
							style={{ top: blockAnchor.top, left: blockAnchor.left + 30 }}
							role="menu"
						>
							{menuItems.map(item => (
								<button
									key={item.id}
									type="button"
									role="menuitem"
									className="note-editor-prosemirror-menu-item"
									onMouseDown={onPlusMouseDown}
									onClick={() => onMenuItemClick(item.id)}
								>{item.label}</button>
							))}
						</div>
					)}
				</div>
			</div>
		</div>
	);
};

export default forwardRef(ProseMirror);
