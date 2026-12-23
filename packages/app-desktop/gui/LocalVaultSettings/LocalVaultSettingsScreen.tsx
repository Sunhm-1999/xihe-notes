import * as React from 'react';
import { useEffect, useState } from 'react';
import { connect } from 'react-redux';
import { Dispatch } from 'redux';
import { AppState } from '../../app.reducer';
import { _ } from '@joplin/lib/locale';
import Setting from '@joplin/lib/models/Setting';
import shim from '@joplin/lib/shim';
import bridge from '../../services/bridge';
import Button from '../Button/Button';
import ButtonBar from '../ConfigScreen/ButtonBar';
import LocalVaultService from '@joplin/lib/services/localVault/LocalVaultService';
import { toForwardSlashes } from '@joplin/lib/path-utils';

interface Props {
	dispatch: Dispatch;
	style: { width: number; height: number };
}

const isInsidePath = (childPath: string, parentPath: string) => {
	if (!childPath || !parentPath) return false;
	const child = toForwardSlashes(shim.fsDriver().resolve(childPath));
	const parent = toForwardSlashes(shim.fsDriver().resolve(parentPath));
	return child === parent || child.startsWith(`${parent}/`);
};

const LocalVaultSettingsScreenComponent: React.FC<Props> = props => {
	const [vaultPath, setVaultPath] = useState(Setting.value('localVault.path'));
	const [exportPath, setExportPath] = useState(Setting.value('localVault.exportPath'));
	const [busy, setBusy] = useState(false);
	const [hasChanges, setHasChanges] = useState(false);

	useEffect(() => {
		setHasChanges(
			vaultPath !== Setting.value('localVault.path') ||
			exportPath !== Setting.value('localVault.exportPath'),
		);
	}, [vaultPath, exportPath]);

	const onBrowse = async (currentPath: string, setPath: (path: string)=> void) => {
		const paths = await bridge().showOpenDialog({
			properties: ['openDirectory', 'createDirectory'],
			defaultPath: currentPath || undefined,
		});
		if (paths && paths.length) setPath(paths[0]);
	};

	const onSave = async () => {
		if (busy) return;
		setBusy(true);
		try {
			const newVaultPath = vaultPath.trim();
			const newExportPath = exportPath.trim();

			if (isInsidePath(newExportPath, newVaultPath)) {
				bridge().showErrorMessageBox(_('The default export folder cannot be inside the local document storage folder.'));
				return;
			}

			if (newVaultPath) await shim.fsDriver().mkdir(newVaultPath);
			if (newExportPath) await shim.fsDriver().mkdir(newExportPath);

			Setting.setValue('localVault.path', newVaultPath);
			Setting.setValue('localVault.exportPath', newExportPath);

			await LocalVaultService.instance().reload();
			const rootFolderId = await LocalVaultService.instance().prepareNotesRoot();
			if (rootFolderId) {
				props.dispatch({ type: 'ROOT_FOLDER_SET', id: rootFolderId });
			}
			props.dispatch({ type: 'NAV_BACK' });
		} catch (error) {
			bridge().showErrorMessageBox(error.message);
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="local-vault-settings" style={{ height: props.style?.height }}>
			<div className="local-vault-settings-content">
				<h2>{_('Local storage settings')}</h2>
				<p className="description">
					{_('Directories and notes are stored as plain Markdown files in the local document storage folder. The local database is only used as a cache, and changes made to the files are synchronised back into Dewquill.')}
				</p>

				<div className="settingRow">
					<label htmlFor="local-vault-path">{_('Local document storage folder (import path)')}</label>
					<div className="pathInput">
						<input
							id="local-vault-path"
							type="text"
							value={vaultPath}
							onChange={event => setVaultPath(event.target.value)}
							spellCheck={false}
						/>
						<Button title={_('Browse...')} onClick={() => onBrowse(vaultPath, setVaultPath)} />
					</div>
					<p className="hint">
						{_('Directories map to sub-folders and notes to .md files. Leave empty to disable file-based storage. Changing this path does not move existing files.')}
					</p>
				</div>

				<div className="settingRow">
					<label htmlFor="local-vault-export-path">{_('Default export folder')}</label>
					<div className="pathInput">
						<input
							id="local-vault-export-path"
							type="text"
							value={exportPath}
							onChange={event => setExportPath(event.target.value)}
							spellCheck={false}
						/>
						<Button title={_('Browse...')} onClick={() => onBrowse(exportPath, setExportPath)} />
					</div>
					<p className="hint">
						{_('Folder initially selected when exporting notes and directories.')}
					</p>
				</div>
			</div>

			<ButtonBar
				hasChanges={hasChanges && !busy}
				onCancelClick={() => props.dispatch({ type: 'NAV_BACK' })}
				onSaveClick={() => void onSave()}
			/>
		</div>
	);
};

const mapStateToProps = (state: AppState) => ({
	themeId: state.settings.theme,
});

export default connect(mapStateToProps)(LocalVaultSettingsScreenComponent);
