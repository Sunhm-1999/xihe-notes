import { RendererControl } from '@joplin/editor/ProseMirror/types';
import { MarkupLanguage } from '@joplin/renderer';
import HtmlToMd from '@joplin/lib/HtmlToMd';
import { NoteBodyEditorProps } from '../../../utils/types';
import markupRenderOptions from '../../../utils/markupRenderOptions';

const renderNodeToHtml = (node: Node) => {
	const container = document.createElement('div');
	container.appendChild(node.cloneNode(true));
	return container;
};

const createRendererControl = (propsRef: { current: NoteBodyEditorProps }): RendererControl => {
	return {
		renderMarkupToHtml: async (markup, options) => {
			const props = propsRef.current;
			const markupLanguage = options.forceMarkdown ? MarkupLanguage.Markdown : props.contentMarkupLanguage;
			return props.markupToHtml(markupLanguage, markup, markupRenderOptions({
				bodyOnly: true,
				splitted: false,
				externalAssetsOnly: false,
				replaceResourceInternalToExternalLinks: false,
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

export default createRendererControl;
