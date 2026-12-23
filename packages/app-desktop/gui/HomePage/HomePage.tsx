import * as React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { connect } from 'react-redux';
import { Dispatch } from 'redux';
import { _ } from '@joplin/lib/locale';
import Folder from '@joplin/lib/models/Folder';
import BaseItem from '@joplin/lib/models/BaseItem';
import { ModelType } from '@joplin/lib/BaseModel';
import { NoteEntity } from '@joplin/lib/services/database/types';
import LocalVaultService from '@joplin/lib/services/localVault/LocalVaultService';
import CommandService from '@joplin/lib/services/CommandService';
import time from '@joplin/lib/time';
import { FileSystemItem, ImportModuleOutputFormat } from '@joplin/lib/services/interop/types';
import { basename } from '@joplin/lib/path-utils';
import bridge from '../../services/bridge';
import RecentNotesService from '../../services/recentNotes/RecentNotesService';
import { AppState } from '../../app.reducer';
import { createNoteInNotesRoot } from '../WindowCommandsAndDialogs/commands/newNote';
import Button, { ButtonLevel } from '../Button/Button';
import { HomeEmptyIllustration } from '../joplinsIllustrations';
import Logger from '@joplin/utils/Logger';
import { JoplinsNotebookIcon, JoplinsPlusIcon } from '../joplinsIcons';
import noteExcerpt from './noteExcerpt';
import relativeNoteTime from './relativeNoteTime';

const Menu = bridge().Menu;
const MenuItem = bridge().MenuItem;

const logger = Logger.create('HomePage');

interface Props {
	dispatch: Dispatch;
	folders: AppState['folders'];
	themeId: number;
}

const recentLimit = 10;

const HomePage: React.FC<Props> = props => {
	const [recentNotes, setRecentNotes] = useState<NoteEntity[]>([]);
	const [isLoading, setIsLoading] = useState(true);
	const [isBusy, setIsBusy] = useState(false);
	const [hasLoadError, setHasLoadError] = useState(false);

	const loadRecentNotes = useCallback(async () => {
		setIsLoading(true);
		setHasLoadError(false);
		try {
			const ids = RecentNotesService.noteIds();
			const items = await BaseItem.loadItemsByIds(ids);
			const noteById: Record<string, NoteEntity> = {};
			for (const item of items) {
				if (item.type_ !== ModelType.Note) continue;
				noteById[item.id] = item as NoteEntity;
			}
			const notes = ids
				.map(id => noteById[id])
				.filter(note => !!note && !note.deleted_time && !note.is_conflict)
				.slice(0, recentLimit);
			setRecentNotes(notes);
		} catch (error) {
			logger.warn('Could not load recent notes:', error);
			setHasLoadError(true);
		} finally {
			setIsLoading(false);
		}
	}, []);

	useEffect(() => {
		void loadRecentNotes();
	}, [loadRecentNotes]);

	const rootFolderId = useCallback(async () => {
		return await LocalVaultService.instance().getRootFolderId();
	}, []);

	const createNewNote = useCallback(async () => {
		if (isBusy) return;
		setIsBusy(true);
		try {
			await createNoteInNotesRoot();
		} catch (error) {
			bridge().showErrorMessageBox(error.message);
		} finally {
			setIsBusy(false);
		}
	}, [isBusy]);

	const openNote = useCallback((note: NoteEntity) => {
		props.dispatch({
			type: 'FOLDER_AND_NOTE_SELECT',
			folderId: note.parent_id,
			noteId: note.id,
		});
		props.dispatch({ type: 'MAIN_VIEW_SET', view: 'notes' });
	}, [props]);

	const importMarkdown = useCallback(async (sourceType: 'file'|'folder') => {
		if (isBusy) return;
		setIsBusy(true);
		try {
			const folderId = await rootFolderId();
			if (!folderId) throw new Error(_('Could not find the notes root folder.'));

			const paths = await bridge().showOpenDialog(
				sourceType === 'file'
					? {
						properties: ['openFile'],
						filters: [{ name: _('Markdown'), extensions: ['md', 'markdown'] }],
					}
					: { properties: ['openDirectory', 'createDirectory'] },
			);
			if (!paths || !paths.length) return;
			const sourcePath = paths[0];

			let destinationFolderId = folderId;
			if (sourceType === 'folder') {
				const title = await Folder.findUniqueItemTitle(basename(sourcePath), folderId);
				const folder = await Folder.save({ title, parent_id: folderId });
				destinationFolderId = folder.id;
			}

			await CommandService.instance().execute('importFrom', {
				sourcePath,
				sourceType: sourceType === 'file' ? FileSystemItem.File : FileSystemItem.Directory,
				destinationFolderId,
				importFormat: 'md',
				outputFormat: ImportModuleOutputFormat.Markdown,
			});

			props.dispatch({ type: 'FOLDER_SELECT', id: destinationFolderId });
			props.dispatch({ type: 'MAIN_VIEW_SET', view: 'notes' });
		} catch (error) {
			bridge().showErrorMessageBox(error.message);
		} finally {
			setIsBusy(false);
		}
	}, [isBusy, props, rootFolderId]);

	const showImportMenu = useCallback((event?: React.MouseEvent) => {
		const menu = new Menu();
		menu.append(new MenuItem({
			label: _('Import markdown file'),
			click: () => { void importMarkdown('file'); },
		}));
		menu.append(new MenuItem({
			label: _('Import folder'),
			click: () => { void importMarkdown('folder'); },
		}));
		menu.popup({ window: bridge().activeWindow() });
		event?.preventDefault();
	}, [importMarkdown]);

	const leadExcerpt = useMemo(() => {
		const lead = recentNotes[0];
		return lead && !lead.is_locked && !lead.encryption_applied ? noteExcerpt(lead.markup_language, lead.body) : '';
	}, [recentNotes]);

	const renderRecentNote = (note: NoteEntity, index: number) => {
		const location = Folder.folderPathString(props.folders, note.parent_id, 60) || _('Notes');
		const modifiedTime = note.user_updated_time || note.updated_time;
		const isLead = index === 0;
		const absoluteDate = modifiedTime ? time.formatMsToLocal(modifiedTime, 'YYYY-MM-DD HH:mm') : '';

		return <button
			key={note.id}
			type='button'
			className={`home-recent-item ${isLead ? '-lead' : ''}`}
			onClick={() => openNote(note)}
		>
			<span className='home-recent-text'>
				<span className='home-recent-title'>{note.title || _('Untitled')}</span>
				{isLead && leadExcerpt ? <span className='home-recent-excerpt'>{leadExcerpt}</span> : null}
				<span className='home-recent-meta'>
					<span className='home-recent-location' title={location}>
						<span className='home-recent-location-icon' aria-hidden='true'><JoplinsNotebookIcon/></span>
						<span>{location}</span>
					</span>
					{modifiedTime ? <span className='home-recent-date' title={absoluteDate}>{relativeNoteTime(modifiedTime)}</span> : null}
				</span>
			</span>
		</button>;
	};

	const renderActions = () => {
		return <div className='home-page-actions'>
			<Button
				type='button'
				level={ButtonLevel.Primary}
				icon={<JoplinsPlusIcon/>}
				title={_('New note')}
				tooltip={_('New note')}
				disabled={isBusy}
				onClick={() => { void createNewNote(); }}
			/>
			<Button
				type='button'
				level={ButtonLevel.Secondary}
				iconName='fas fa-file-import'
				title={_('Import')}
				tooltip={_('Import')}
				disabled={isBusy}
				onClick={() => showImportMenu()}
			/>
			{isBusy ? <span className='home-busy' role='status'>
				<i className='fas fa-spinner fa-spin' aria-hidden='true'/>
				<span className='visually-hidden'>{_('Loading...')}</span>
			</span> : null}
		</div>;
	};

	const hasEmptyState = !isLoading && !hasLoadError && !recentNotes.length;

	return <div className='home-page'>
		<div className='home-page-content' aria-busy={isBusy}>
			<header className='home-page-header'>
				<h1>{_('Home')}</h1>
				{hasEmptyState ? null : renderActions()}
			</header>

			<section className='home-recent' aria-labelledby='home-recent-heading'>
				<h2 id='home-recent-heading'>{_('Recently accessed')}</h2>

				{isLoading ? (
					<div className='home-recent-loading' role='status'>
						<i className='fas fa-spinner fa-spin' aria-hidden='true'/>
						<span>{_('Loading...')}</span>
					</div>
				) : hasLoadError ? (
					<div className='home-recent-error' role='alert'>
						<span className='home-recent-error-icon' aria-hidden='true'><i className='fas fa-exclamation-triangle'/></span>
						<div className='home-recent-error-text'>{_('Failed to load notes')}</div>
						<Button
							type='button'
							level={ButtonLevel.Secondary}
							iconName='fas fa-redo'
							title={_('Retry')}
							disabled={isBusy}
							onClick={() => { void loadRecentNotes(); }}
						/>
					</div>
				) : recentNotes.length ? (
					<div className='home-recent-list'>{recentNotes.map(renderRecentNote)}</div>
				) : (
					<div className='home-empty'>
						<HomeEmptyIllustration themeId={props.themeId}/>
						<div className='home-empty-title'>{_('No recently accessed notes')}</div>
						<div className='home-empty-actions'>{renderActions()}</div>
					</div>
				)}
			</section>
		</div>
	</div>;
};

const mapStateToProps = (state: AppState) => {
	return {
		folders: state.folders,
		themeId: state.settings.theme,
	};
};

export default connect(mapStateToProps)(HomePage);
