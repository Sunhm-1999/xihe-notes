import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { _ } from '@joplin/lib/locale';

export interface CloudConfig {
	secretId: string;
	secretKey: string;
	bucket: string;
	region: string;
	prefix: string;
}

export const defaultCloudConfigPrefix = 'joplin-notes/';

export const defaultCloudConfig = (): CloudConfig => ({
	secretId: '',
	secretKey: '',
	bucket: '',
	region: '',
	prefix: defaultCloudConfigPrefix,
});

export const cloudConfigPath = (profileDir: string) => join(profileDir, 'cloud-config.json');

const parseCloudConfig = (parsed: Record<string, unknown>): CloudConfig => {
	const readString = (name: string, fallbackName?: string) => {
		const value = parsed[name] ?? (fallbackName ? parsed[fallbackName] : undefined);
		return typeof value === 'string' ? value.trim() : '';
	};

	const rawPrefix = readString('prefix').replace(/^\/+/, '');
	const prefix = rawPrefix ? (rawPrefix.endsWith('/') ? rawPrefix : `${rawPrefix}/`) : defaultCloudConfigPrefix;

	return {
		secretId: readString('secretId', 'SecretId'),
		secretKey: readString('secretKey', 'SecretKey'),
		bucket: readString('bucket', 'Bucket'),
		region: readString('region', 'Region'),
		prefix,
	};
};

export const missingCloudConfigFields = (config: CloudConfig) => {
	const requiredFields: (keyof CloudConfig)[] = ['secretId', 'secretKey', 'bucket', 'region'];
	return requiredFields.filter(field => !config[field]);
};

export const readCloudConfig = (profileDir: string): CloudConfig => {
	const configPath = cloudConfigPath(profileDir);
	let rawConfig: string;
	try {
		rawConfig = readFileSync(configPath, 'utf8');
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
			throw new Error(_('Cloud storage is not configured. Open Settings > Cloud drive to configure it.'));
		}
		throw new Error(_('Cannot read cloud configuration at %s', configPath));
	}

	let parsed: unknown;
	try {
		parsed = JSON.parse(rawConfig);
	} catch (error) {
		throw new Error(_('Invalid cloud configuration at %s', configPath));
	}

	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
		throw new Error(_('Invalid cloud configuration at %s', configPath));
	}

	return parseCloudConfig(parsed as Record<string, unknown>);
};

const writeConfigFile = (configPath: string, config: CloudConfig) => {
	mkdirSync(dirname(configPath), { recursive: true });
	writeFileSync(configPath, `${JSON.stringify(config, null, '\t')}\n`, { encoding: 'utf8', mode: 0o600 });
	try {
		chmodSync(configPath, 0o600);
	} catch (error) {
		// Some platforms, such as Windows, do not support chmod.
	}
};

export const writeCloudConfig = (profileDir: string, rawConfig: CloudConfig) => {
	const config = parseCloudConfig(rawConfig as unknown as Record<string, unknown>);
	if (missingCloudConfigFields(config).length) {
		throw new Error(_('Cloud storage configuration is incomplete. Open Settings > Cloud drive to configure it.'));
	}

	const configPath = cloudConfigPath(profileDir);
	const tempPath = `${configPath}.tmp`;
	writeConfigFile(tempPath, config);
	renameSync(tempPath, configPath);
	return config;
};

export const ensureCloudConfigFile = (profileDir: string, templatePath?: string) => {
	const configPath = cloudConfigPath(profileDir);
	if (existsSync(configPath)) return false;

	let config = defaultCloudConfig();
	if (templatePath && existsSync(templatePath)) {
		try {
			config = parseCloudConfig(JSON.parse(readFileSync(templatePath, 'utf8')) as Record<string, unknown>);
		} catch (error) {
			// Fall back to the built-in defaults if the packaged template is invalid.
		}
	}

	const configPathTemp = `${configPath}.tmp`;
	writeConfigFile(configPathTemp, config);
	renameSync(configPathTemp, configPath);
	return true;
};
