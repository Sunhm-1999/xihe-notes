import { MarkupLanguage } from '@joplin/renderer';
import { RenderResult } from '@joplin/renderer/types';
import { NoteBodyEditorProps } from '../../utils/types';
import createRendererControl from './utils/rendererControl';

describe('ProseMirror', () => {
	test('should render resources as Joplin references rather than external paths', async () => {
		const resourceInfos = { resourceId: { item: { id: 'resourceId' } } };
		const renderResult: RenderResult = { html: '<p></p>', cssStrings: [], pluginAssets: [] };
		const markupToHtml = jest.fn(async () => renderResult);
		const props = {
			contentMarkupLanguage: MarkupLanguage.Markdown,
			contentOriginalCss: '',
			markupToHtml,
			resourceInfos,
			resourceDirectory: '/resources',
			noteId: 'noteId',
			useCustomPdfViewer: false,
			whiteBackgroundNoteRendering: false,
			showNoteLinkIcon: true,
			contentMaxWidth: 720,
		} as unknown as NoteBodyEditorProps;
		const renderer = createRendererControl({ current: props });

		await renderer.renderMarkupToHtml('![alt](:/resourceId)', { forceMarkdown: false, isFullPageRender: true });

		expect(markupToHtml).toHaveBeenCalledWith(
			MarkupLanguage.Markdown,
			'![alt](:/resourceId)',
			expect.objectContaining({
				replaceResourceInternalToExternalLinks: false,
				resourceInfos,
			}),
		);
	});

	test('should keep resource references when converting edited HTML to Markdown', () => {
		const props = {
			contentMarkupLanguage: MarkupLanguage.Markdown,
			contentOriginalCss: '',
		} as unknown as NoteBodyEditorProps;
		const renderer = createRendererControl({ current: props });
		const image = document.createElement('img');
		image.setAttribute('data-resource-id', 'resourceId');
		image.setAttribute('src', 'file:///resources/image.png');
		const container = document.createElement('div');
		container.appendChild(image);

		expect(renderer.renderHtmlToMarkup(container)).toContain(':/resourceId');
	});
});
