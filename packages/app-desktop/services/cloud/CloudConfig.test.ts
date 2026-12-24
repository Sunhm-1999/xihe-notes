import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { _ } from '@joplin/lib/locale';
import {
	cloudConfigPath,
	defaultCloudConfig,
	ensureCloudConfigFile,
	missingCloudConfigFields,
	readCloudConfig,
	writeCloudConfig,
} from './CloudConfig';

describe('CloudConfig', () => {
	let profileDir: string;

	beforeEach(() => {
		profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'joplin-cloud-config-'));
	});

	afterEach(() => {
		fs.rmSync(profileDir, { recursive: true, force: true });
	});

	test('reads the configuration and normalises the prefix', () => {
		fs.writeFileSync(cloudConfigPath(profileDir), JSON.stringify({
			SecretId: ' secret-id ',
			SecretKey: 'secret-key',
			Bucket: 'bucket-1250000000',
			Region: 'ap-shanghai',
			prefix: '/notes',
		}));

		expect(readCloudConfig(profileDir)).toEqual({
			secretId: 'secret-id',
			secretKey: 'secret-key',
			bucket: 'bucket-1250000000',
			region: 'ap-shanghai',
			prefix: 'notes/',
		});
	});

	test('uses the default prefix when none is set', () => {
		fs.writeFileSync(cloudConfigPath(profileDir), JSON.stringify({
			secretId: 'secret-id',
			secretKey: 'secret-key',
			bucket: 'bucket-1250000000',
			region: 'ap-shanghai',
		}));

		expect(readCloudConfig(profileDir).prefix).toBe('joplin-notes/');
	});

	test('reports a missing configuration file', () => {
		expect(() => readCloudConfig(profileDir)).toThrow(_('Cloud storage is not configured. Open Settings > Cloud drive to configure it.'));
	});

	test('reports invalid JSON', () => {
		fs.writeFileSync(cloudConfigPath(profileDir), '{ invalid');
		expect(() => readCloudConfig(profileDir)).toThrow(_('Invalid cloud configuration at %s', cloudConfigPath(profileDir)));
	});

	test('lists the required fields that are missing', () => {
		expect(missingCloudConfigFields(defaultCloudConfig())).toEqual(['secretId', 'secretKey', 'bucket', 'region']);
	});

	test('writes a complete configuration with private permissions', () => {
		const written = writeCloudConfig(profileDir, {
			secretId: ' secret-id ',
			secretKey: 'secret-key',
			bucket: 'bucket-1250000000',
			region: 'ap-shanghai',
			prefix: '/notes',
		});

		expect(written).toEqual({
			secretId: 'secret-id',
			secretKey: 'secret-key',
			bucket: 'bucket-1250000000',
			region: 'ap-shanghai',
			prefix: 'notes/',
		});
		expect(readCloudConfig(profileDir)).toEqual(written);
		if (process.platform !== 'win32') {
			expect(fs.statSync(cloudConfigPath(profileDir)).mode & 0o777).toBe(0o600);
		}
	});

	test('refuses to write an incomplete configuration', () => {
		expect(() => writeCloudConfig(profileDir, defaultCloudConfig())).toThrow(_('Cloud storage configuration is incomplete. Open Settings > Cloud drive to configure it.'));
		expect(fs.existsSync(cloudConfigPath(profileDir))).toBe(false);
	});

	test('creates the template once and keeps an existing configuration', () => {
		const templatePath = path.join(profileDir, 'template.json');
		fs.writeFileSync(templatePath, JSON.stringify({ prefix: 'custom/' }));

		expect(ensureCloudConfigFile(profileDir, templatePath)).toBe(true);
		expect(readCloudConfig(profileDir).prefix).toBe('custom/');
		expect(missingCloudConfigFields(readCloudConfig(profileDir))).toHaveLength(4);

		writeCloudConfig(profileDir, {
			secretId: 'secret-id',
			secretKey: 'secret-key',
			bucket: 'bucket-1250000000',
			region: 'ap-shanghai',
			prefix: 'joplin-notes/',
		});
		expect(ensureCloudConfigFile(profileDir, templatePath)).toBe(false);
		expect(readCloudConfig(profileDir).secretId).toBe('secret-id');
	});
});
