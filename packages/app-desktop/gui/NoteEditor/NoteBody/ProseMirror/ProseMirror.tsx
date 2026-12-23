import * as React from 'react';
import { ForwardedRef, forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import createEditor, { ProseMirrorControl } from '@joplin/editor/ProseMirror/createEditor';
import { RendererControl, OnCreateCodeEditor } from '@joplin/editor/ProseMirror/types';
import { EditorEvent, EditorEventType } from '@joplin/editor/events';
import { EditorCommandType, EditorKeymap, EditorLanguageType, EditorSettings } from '@joplin/editor/types';
import { applyBlockMenuItem, BlockMenuItem, getActiveTopLevelBlock } from '@joplin/editor/ProseMirror/blockMenu';
import { themeStyle } from '@joplin/lib/theme';
import { _ } from '@joplin/lib/locale';
import { blur, focus } from '@joplin/lib/utils/focusHandler';
import Setting from '@joplin/lib/models/Setting';
import shim from '@joplin/lib/shim';
import HtmlToMd from '@joplin/lib/HtmlToMd';
import { MarkupLanguage } from '@joplin/renderer';
import CommandService from '@joplin/lib/services/CommandService';
import Logger from '@joplin/utils/Logger';
import markupRenderOptions from '../../utils/markupRenderOptions';
import { NoteBodyEditorProps, NoteBodyEditorRef, ScrollOptions, ScrollOptionTypes } from '../../utils/types';
import joplinCommandToProseMirrorCommand from './utils/commands';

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

const renderNodeToHtml = (node: Node) => {
	const container = document.createElement('div');
	container.appendChild(node.cloneNode(true));
	return container;
};

const createRendererControl = (propsRef: React.MutableRefObject<NoteBodyEditorProps>): RendererControl => {
	return {
		renderMarkupToHtml: async (markup, options) => {
			const props = propsRef.current;
			const markupLanguage = options.forceMarkdown ? MarkupLanguage.Markdown : props.contentMarkupLanguage;
			return props.markupToHtml(markupLanguage, markup, markupRenderOptions({
				bodyOnly: true,
				splitted: false,
				externalAssetsOnly: false,
				resourceInfos: props.resourceInfos,
				allowedFilePrefixes: [props.resourceDirectory],
				noteId: props.noteId,
				mapsToLine: true,
				useCustomPdfViewer: props.useCustomPdfViewer,
				whiteBackgroundNoteRendering: props.whiteBackgroundNoteRendering,
				showNoteLinkIcon: props.showNoteLinkIcon,
				contentMaxWidth: props.contentMaxWidth || undefined,
			}));
		},
		renderHtmlToMarkup: (html) => {
			const props = propsRef.current;
			const container = renderNodeToHtml(html);

			for (const element of Array.from(container.querySelectorAll<HTMLElement>('[data-resource-id]'))) {
				const resourceId = element.getAttribute('data-resource-id');
				if (!resourceId) continue;
				if (element.tagName === 'IMG') element.setAttribute('src', `:/${resourceId}`);
				if (element.tagName === 'A') element.setAttribute('href', `:/${resourceId}`);
			}

			if (props.contentMarkupLanguage === MarkupLanguage.Html) {
				const css = props.contentOriginalCss ? `<style>${props.contentOriginalCss}</style>\n` : '';
				return `${css}${container.innerHTML}`;
			}

			return new HtmlToMd().parse(container.innerHTML, {
				preserveImageTagsWithSize: true,
				preserveNestedTables: true,
				preserveTableStyles: true,
				preserveColorStyles: true,
			});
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
	}, [props.themeId, props.disabled, props.contentMarkupLanguage, props.mathEnabled, props.tabMovesFocus, props.baseFontFamily, props.fontSize, props.contentMaxWidth, props.locale]);
};

const ProseMirror = (props: NoteBodyEditorProps, ref: ForwardedRef<NoteBodyEditorRef>) => {
	const mountRef = useRef<HTMLDivElement|null>(null);
	const innerRef = useRef<HTMLDivElement|null>(null);
	const scrollRef = useRef<HTMLDivElement|null>(null);
	const plusRef = useRef<HTMLButtonElement|null>(null);
	const controlRef = useRef<ProseMirrorControl|null>(null);
	const latestMarkupRef = useRef(props.content);
	const latestPropsRef = useRef(props);
	const [editorReady, setEditorReady] = useState(false);
	const [isEmpty, setIsEmpty] = useState(!props.content.trim());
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
	] as const, [props.locale]);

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
		} else if (event.kind === EditorEventType.UpdateSearchDialog) {
			if (event.searchState.dialogVisible !== currentProps.useLocalSearch) {
				currentProps.setShowLocalSearch(event.searchState.dialogVisible);
			}
		}

		if (event.kind === EditorEventType.Change || event.kind === EditorEventType.SelectionRangeChange) {
			refreshBlockAnchor();
		}
	}, [closeMenu, refreshBlockAnchor]);

	const settings = useEditorSettings(props);

	useEffect(() => {
		let disposed = false;
		const parent = mountRef.current;
		if (!parent) return () => {};

		const create = async () => {
			try {
				const control = await createEditor(parent, {
					settings,
					initialText: latestPropsRef.current.content,
					initialNoteId: latestPropsRef.current.noteId,
					onLocalize: _,
					onPasteFile: null,
					onEvent: onEditorEvent,
					onLogMessage: message => logger.debug(message),
				}, createRendererControl(latestPropsRef), createSourceCodeEditor);

				if (disposed) {
					control.remove();
					return;
				}

				controlRef.current = control;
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
		void (async () => {
			await control.updateBody(props.content);
			refreshBlockAnchor();
			latestPropsRef.current.onMessage({ channel: 'noteRenderComplete' });
		})();
	}, [props.content, refreshBlockAnchor]);

	useEffect(() => {
		if (!editorReady) return;
		void controlRef.current?.updateSettings(settings);
	}, [settings, editorReady]);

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
				if (name === 'editor.focus' || name === 'insertText') return true;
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
					{blockAnchor && (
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
