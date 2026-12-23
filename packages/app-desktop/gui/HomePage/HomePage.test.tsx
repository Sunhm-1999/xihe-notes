import * as React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { _ } from '@joplin/lib/locale';
import BaseItem from '@joplin/lib/models/BaseItem';
import Folder from '@joplin/lib/models/Folder';
import { ModelType } from '@joplin/lib/BaseModel';
import { MarkupLanguage } from '@joplin/renderer/types';
import HomePage from './HomePage';
import RecentNotesService from '../../services/recentNotes/RecentNotesService';

jest.mock('../../services/bridge', () => ({
	__esModule: true,
	default: () => ({ Menu: jest.fn(), MenuItem: jest.fn() }),
}));

const renderHome = () => {
	render(<HomePage.WrappedComponent
		dispatch={jest.fn()}
		folders={[]}
		themeId={1}
	/>);
};

describe('HomePage', () => {
	beforeEach(() => {
		const now = Date.now();
		jest.spyOn(RecentNotesService, 'noteIds').mockReturnValue(['lead', 'second']);
		jest.spyOn(BaseItem, 'loadItemsByIds').mockResolvedValue([
			{
				id: 'lead', type_: ModelType.Note, title: 'Lead note', body: '# Lead\n\nThis is **not** plain.', markup_language: MarkupLanguage.Markdown,
				parent_id: 'folder', user_updated_time: now, updated_time: now,
			},
			{
				id: 'second', type_: ModelType.Note, title: 'Second note', body: 'Another body', markup_language: MarkupLanguage.Markdown,
				parent_id: 'folder', user_updated_time: now, updated_time: now,
			},
		]);
		jest.spyOn(Folder, 'folderPathString').mockReturnValue('Notes');
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	it('makes the first recent note a content lead and uses relative time', async () => {
		renderHome();

		const leadTitle = await screen.findByText('Lead note');
		const secondTitle = await screen.findByText('Second note');
		const leadButton = leadTitle.closest('button');
		const secondButton = secondTitle.closest('button');

		expect(leadButton.classList.contains('-lead')).toBe(true);
		expect(secondButton.classList.contains('-lead')).toBe(false);
		expect(leadButton.textContent).toContain('Lead This is not plain.');
		expect(leadButton.querySelector('.home-recent-excerpt')).toBeTruthy();
		expect(secondButton.querySelector('.home-recent-excerpt')).toBeNull();
		expect(leadButton.querySelector('.home-recent-icon')).toBeNull();
		await waitFor(() => expect(screen.getAllByText(_('Just now'))).toHaveLength(2));
	});

	it('does not derive an excerpt from a locked note body', async () => {
		jest.mocked(RecentNotesService.noteIds).mockReturnValue(['locked']);
		jest.mocked(BaseItem.loadItemsByIds).mockResolvedValue([
			{
				id: 'locked', type_: ModelType.Note, title: 'Locked note', body: 'ENCRYPTED', markup_language: MarkupLanguage.Markdown,
				parent_id: 'folder', user_updated_time: Date.now(), updated_time: Date.now(), is_locked: 1,
			},
		]);

		renderHome();

		const leadButton = (await screen.findByText('Locked note')).closest('button');
		expect(leadButton.querySelector('.home-recent-excerpt')).toBeNull();
		expect(leadButton.textContent).not.toContain('ENCRYPTED');
	});
});
