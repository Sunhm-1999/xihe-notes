import * as React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { connect } from 'react-redux';
import { Dispatch } from 'redux';
import { _ } from '@joplin/lib/locale';
import bridge from '../../services/bridge';
import { CloudConfig, defaultCloudConfig, missingCloudConfigFields } from '../../services/cloud/CloudConfig';
import Button, { ButtonLevel } from '../Button/Button';
import PasswordInput from '../PasswordInput/PasswordInput';

interface Props {
	dispatch: Dispatch;
}

type CloudConfigField = 'secretId' | 'secretKey' | 'bucket' | 'region' | 'prefix';

const CloudDriveConfigScreenComponent: React.FC<Props> = props => {
	const [config, setConfig] = useState<CloudConfig>(defaultCloudConfig);
	const [initialConfig, setInitialConfig] = useState<CloudConfig>(defaultCloudConfig);
	const [isLoading, setIsLoading] = useState(true);
	const [isSaving, setIsSaving] = useState(false);
	const [error, setError] = useState('');
	const [status, setStatus] = useState('');

	useEffect(() => {
		let cancelled = false;
		void (async () => {
			try {
				const loadedConfig = await bridge().cloudGetConfig();
				if (cancelled) return;
				setConfig(loadedConfig);
				setInitialConfig(loadedConfig);
			} catch (loadError) {
				if (cancelled) return;
				setError(_('Failed to load cloud storage settings: %s', loadError.message));
			} finally {
				if (!cancelled) setIsLoading(false);
			}
		})();

		return () => {
			cancelled = true;
		};
	}, []);

	const updateField = useCallback((field: CloudConfigField) => (event: React.ChangeEvent<HTMLInputElement>) => {
		const value = event.currentTarget.value;
		setConfig(previous => ({ ...previous, [field]: value }));
		setError('');
		setStatus('');
	}, []);

	const missingFields = useMemo(() => missingCloudConfigFields(config), [config]);
	const hasChanges = useMemo(() => JSON.stringify(config) !== JSON.stringify(initialConfig), [config, initialConfig]);

	const onSave = useCallback(async () => {
		if (isSaving || !hasChanges || missingFields.length) return;

		setIsSaving(true);
		setError('');
		setStatus('');
		try {
			const savedConfig = await bridge().cloudSetConfig(config);
			setConfig(savedConfig);
			setInitialConfig(savedConfig);
			setStatus(_('Cloud storage settings saved.'));
			props.dispatch({ type: 'CLOUD_DIRECTORY_VERSION_BUMP' });
		} catch (saveError) {
			setError(_('Failed to save cloud storage settings: %s', saveError.message));
		} finally {
			setIsSaving(false);
		}
	}, [config, hasChanges, isSaving, missingFields.length, props]);

	const configPath = `${bridge().rootProfileDir().replace(/[\\/]+$/, '')}/cloud-config.json`;

	return (
		<div className="cloud-storage-settings">
			<h2>{_('Cloud storage settings')}</h2>
			<p className="description">
				{_('Configure the Tencent Cloud COS storage used by the cloud drive. The settings below are saved in the cloud-config.json file in the application profile directory.')}
			</p>
			<p className="config-path">{_('Configuration file: %s', configPath)}</p>

			{isLoading ? (
				<div className="cloud-storage-settings-loading" role="status">
					<i className="fas fa-spinner fa-spin" aria-hidden="true"/>
					<span>{_('Loading...')}</span>
				</div>
			) : (
				<div className="cloud-storage-settings-form">
					{missingFields.length ? (
						<div className="cloud-storage-settings-notice">
							{_('Cloud storage is not configured yet. Fill in the fields below and save.')}
						</div>
					) : null}

					<div className="settingRow">
						<label htmlFor="cloud-storage-secret-id">{_('Secret ID')}</label>
						<input
							id="cloud-storage-secret-id"
							className="field"
							type="text"
							value={config.secretId}
							onChange={updateField('secretId')}
							spellCheck={false}
							autoComplete="off"
						/>
					</div>

					<div className="settingRow">
						<label htmlFor="cloud-storage-secret-key">{_('Secret Key')}</label>
						<PasswordInput
							inputId="cloud-storage-secret-key"
							value={config.secretKey}
							onChange={updateField('secretKey')}
						/>
					</div>

					<div className="settingRow">
						<label htmlFor="cloud-storage-bucket">{_('Bucket')}</label>
						<input
							id="cloud-storage-bucket"
							className="field"
							type="text"
							value={config.bucket}
							onChange={updateField('bucket')}
							placeholder="my-bucket-1250000000"
							spellCheck={false}
							autoComplete="off"
						/>
					</div>

					<div className="settingRow">
						<label htmlFor="cloud-storage-region">{_('Region')}</label>
						<input
							id="cloud-storage-region"
							className="field"
							type="text"
							value={config.region}
							onChange={updateField('region')}
							placeholder="ap-shanghai"
							spellCheck={false}
							autoComplete="off"
						/>
						<p className="hint">{_('For example: ap-shanghai.')}</p>
					</div>

					<div className="settingRow">
						<label htmlFor="cloud-storage-prefix">{_('Cloud drive folder prefix')}</label>
						<input
							id="cloud-storage-prefix"
							className="field"
							type="text"
							value={config.prefix}
							onChange={updateField('prefix')}
							placeholder="joplin-notes/"
							spellCheck={false}
							autoComplete="off"
						/>
						<p className="hint">{_('Files are stored under this prefix in the bucket. Leave it as joplin-notes/ unless you need a different one.')}</p>
					</div>

					<div className="cloud-storage-settings-actions">
						<Button
							level={ButtonLevel.Primary}
							title={isSaving ? _('Saving...') : _('Save')}
							disabled={!hasChanges || isSaving || missingFields.length > 0}
							onClick={() => void onSave()}
						/>
						{status && <div className="cloud-storage-settings-status" role="status">{status}</div>}
					</div>

					{error && <div className="cloud-storage-settings-error" role="alert">{error}</div>}
				</div>
			)}
		</div>
	);
};

export default connect(null)(CloudDriveConfigScreenComponent);
