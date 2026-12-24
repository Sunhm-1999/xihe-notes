import * as React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from 'styled-components';
import { themeStyle } from '@joplin/lib/theme';
import { _ } from '@joplin/lib/locale';
import CloudDriveConfigScreen from './CloudDriveConfigScreen';
import { CloudConfig, defaultCloudConfig } from '../../services/cloud/CloudConfig';

const mockCloudGetConfig = jest.fn();
const mockCloudSetConfig = jest.fn();

jest.mock('../../services/bridge', () => ({
	__esModule: true,
	default: () => ({
		cloudGetConfig: (...args: unknown[]) => mockCloudGetConfig(...args),
		cloudSetConfig: (...args: unknown[]) => mockCloudSetConfig(...args),
		rootProfileDir: () => '/home/test/.config/joplin-desktop',
	}),
}));

const configuredCloud: CloudConfig = {
	secretId: 'secret-id',
	secretKey: 'secret-key',
	bucket: 'bucket-1250000000',
	region: 'ap-shanghai',
	prefix: 'joplin-notes/',
};

const renderScreen = () => {
	const dispatch = jest.fn();
	render(
		<ThemeProvider theme={themeStyle(1)}>
			<CloudDriveConfigScreen.WrappedComponent dispatch={dispatch}/>
		</ThemeProvider>,
	);
	return dispatch;
};

describe('CloudDriveConfigScreen', () => {
	beforeEach(() => {
		mockCloudGetConfig.mockReset();
		mockCloudSetConfig.mockReset();
	});

	test('loads the configuration and saves changes to cloud-config.json', async () => {
		mockCloudGetConfig.mockResolvedValue(configuredCloud);
		mockCloudSetConfig.mockImplementation(async (config: CloudConfig) => config);
		const dispatch = renderScreen();

		const bucketInput = await screen.findByLabelText(_('Bucket')) as HTMLInputElement;
		expect(bucketInput.value).toBe('bucket-1250000000');
		fireEvent.change(bucketInput, { target: { value: 'bucket-new' } });
		fireEvent.click(screen.getByRole('button', { name: _('Save') }));

		await waitFor(() => expect(mockCloudSetConfig).toHaveBeenCalledWith({
			...configuredCloud,
			bucket: 'bucket-new',
		}));
		await waitFor(() => expect(dispatch).toHaveBeenCalledWith({ type: 'CLOUD_DIRECTORY_VERSION_BUMP' }));
		expect(await screen.findByText(_('Cloud storage settings saved.'))).toBeTruthy();
	});

	test('does not allow saving an incomplete configuration', async () => {
		mockCloudGetConfig.mockResolvedValue(defaultCloudConfig());
		renderScreen();

		await screen.findByLabelText(_('Secret ID'));
		const saveButton = screen.getByRole('button', { name: _('Save') });
		expect(saveButton.hasAttribute('disabled')).toBe(true);
	});
});
