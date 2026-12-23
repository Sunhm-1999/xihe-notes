import COS = require('cos-nodejs-sdk-v5');
import { readFileSync } from 'fs';
import { join } from 'path';
import type { CloudDirectoryListing, CloudFileEntry, CloudFolderEntry } from './types';
import { cloudFileNameFromKey, cloudFolderNameFromKey, ensureTrailingSlash, normalizeRelativePrefix } from './CloudPathUtils';

const defaultPrefix = 'joplin-notes/';

interface CloudConfig {
	secretId: string;
	secretKey: string;
	bucket: string;
	region: string;
	prefix: string;
}

const isNotFoundError = (error: unknown) => {
	const e = error as { statusCode?: number; code?: string | number; Code?: string };
	return Number(e?.statusCode) === 404 || Number(e?.code) === 404 || e?.Code === 'NoSuchKey' || e?.code === 'NoSuchKey';
};

const compareNames = (a: { name: string }, b: { name: string }) => {
	return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
};

export default class CloudService {
	private readonly config_: CloudConfig;
	private readonly cos_: COS;
	private readonly rootPrefix_: string;

	public constructor(profileDir: string) {
		this.config_ = CloudService.readConfig_(profileDir);
		this.rootPrefix_ = this.config_.prefix;
		this.cos_ = new COS({
			SecretId: this.config_.secretId,
			SecretKey: this.config_.secretKey,
		});
	}

	private static readConfig_(profileDir: string): CloudConfig {
		const configPath = join(profileDir, 'cloud-config.json');
		let rawConfig: string;
		try {
			rawConfig = readFileSync(configPath, 'utf8');
		} catch (error) {
			throw new Error(`Cannot read cloud configuration at ${configPath}`);
		}

		let parsed: Record<string, unknown>;
		try {
			parsed = JSON.parse(rawConfig) as Record<string, unknown>;
		} catch (error) {
			throw new Error(`Invalid cloud configuration at ${configPath}`);
		}

		const readString = (name: string, fallbackName?: string) => {
			const value = parsed[name] ?? (fallbackName ? parsed[fallbackName] : undefined);
			return typeof value === 'string' ? value.trim() : '';
		};

		const secretId = readString('secretId', 'SecretId');
		const secretKey = readString('secretKey', 'SecretKey');
		const bucket = readString('bucket', 'Bucket');
		const region = readString('region', 'Region');
		const prefix = readString('prefix') || defaultPrefix;
		if (!secretId || !secretKey || !bucket || !region) {
			throw new Error(`Cloud configuration at ${configPath} is missing required fields`);
		}

		return {
			secretId,
			secretKey,
			bucket,
			region,
			prefix: ensureTrailingSlash(prefix.replace(/^\/+/, '')) || defaultPrefix,
		};
	}

	public get rootPrefix() {
		return this.rootPrefix_;
	}

	public async listDirectory(relativePrefix: string): Promise<CloudDirectoryListing> {
		const prefix = normalizeRelativePrefix(relativePrefix);
		const fullPrefix = this.rootPrefix_ + prefix;
		const folders: CloudFolderEntry[] = [];
		const files: CloudFileEntry[] = [];
		const seenFolders = new Set<string>();
		let marker: string = undefined;

		while (true) {
			const data = await this.cos_.getBucket({
				Bucket: this.config_.bucket,
				Region: this.config_.region,
				Prefix: fullPrefix,
				Delimiter: '/',
				MaxKeys: 1000,
				Marker: marker,
			});

			for (const commonPrefix of data.CommonPrefixes ?? []) {
				const relativeKey = commonPrefix.Prefix.slice(this.rootPrefix_.length);
				if (!relativeKey.endsWith('/') || seenFolders.has(relativeKey)) continue;
				seenFolders.add(relativeKey);
				folders.push({
					kind: 'folder',
					name: cloudFolderNameFromKey(relativeKey),
					key: relativeKey,
				});
			}

			for (const object of data.Contents ?? []) {
				if (object.Key === fullPrefix || object.Key.endsWith('/')) continue;
				if (!object.Key.startsWith(fullPrefix)) continue;
				files.push({
					kind: 'file',
					name: cloudFileNameFromKey(object.Key),
					key: object.Key.slice(this.rootPrefix_.length),
					size: parseInt(object.Size, 10) || 0,
					lastModified: Date.parse(object.LastModified) || 0,
				});
			}

			if (String(data.IsTruncated).toLowerCase() !== 'true' || !data.NextMarker) break;
			marker = data.NextMarker;
		}

		folders.sort(compareNames);
		files.sort(compareNames);
		return {
			rootPrefix: this.rootPrefix_,
			prefix,
			folders,
			files,
		};
	}

	public async fileExists(relativeKey: string): Promise<boolean> {
		try {
			await this.cos_.headObject({
				Bucket: this.config_.bucket,
				Region: this.config_.region,
				Key: this.rootPrefix_ + relativeKey,
			});
			return true;
		} catch (error) {
			if (isNotFoundError(error)) return false;
			throw error;
		}
	}

	public async uploadText(relativeKey: string, text: string, contentType: string) {
		if (!relativeKey || relativeKey.endsWith('/')) throw new Error('Invalid cloud file key');
		await this.cos_.putObject({
			Bucket: this.config_.bucket,
			Region: this.config_.region,
			Key: this.rootPrefix_ + relativeKey.replace(/^\/+/, ''),
			Body: text,
			ContentType: contentType,
		});
	}

	public async downloadText(relativeKey: string) {
		if (!relativeKey || relativeKey.endsWith('/')) throw new Error('Invalid cloud file key');
		const result = await this.cos_.getObject({
			Bucket: this.config_.bucket,
			Region: this.config_.region,
			Key: this.rootPrefix_ + relativeKey.replace(/^\/+/, ''),
		});
		const body = result.Body;
		if (typeof body === 'string') return body;
		if (Buffer.isBuffer(body)) return body.toString('utf8');
		return Buffer.from(body).toString('utf8');
	}

	public async createFolder(relativeFolderKey: string) {
		const folderKey = normalizeRelativePrefix(relativeFolderKey);
		if (!folderKey) throw new Error('Invalid cloud folder key');
		await this.cos_.putObject({
			Bucket: this.config_.bucket,
			Region: this.config_.region,
			Key: this.rootPrefix_ + folderKey,
			Body: '',
			ContentType: 'application/x-directory',
		});
	}

	public async deleteFile(relativeKey: string) {
		const key = relativeKey?.replace(/^\/+/, '');
		if (!key || key.endsWith('/')) throw new Error('Invalid cloud file key');
		await this.cos_.deleteObject({
			Bucket: this.config_.bucket,
			Region: this.config_.region,
			Key: this.rootPrefix_ + key,
		});
	}

	public async deleteFolder(relativeFolderKey: string) {
		const folderKey = normalizeRelativePrefix(relativeFolderKey);
		if (!folderKey) throw new Error('Invalid cloud folder key');

		const fullPrefix = this.rootPrefix_ + folderKey;
		const keys: string[] = [];
		let marker: string = undefined;

		while (true) {
			const data = await this.cos_.getBucket({
				Bucket: this.config_.bucket,
				Region: this.config_.region,
				Prefix: fullPrefix,
				MaxKeys: 1000,
				Marker: marker,
			});

			for (const object of data.Contents ?? []) {
				if (object.Key.startsWith(fullPrefix)) keys.push(object.Key);
			}

			if (String(data.IsTruncated).toLowerCase() !== 'true' || !data.NextMarker) break;
			marker = data.NextMarker;
		}

		for (let index = 0; index < keys.length; index += 1000) {
			const result = await this.cos_.deleteMultipleObject({
				Bucket: this.config_.bucket,
				Region: this.config_.region,
				Objects: keys.slice(index, index + 1000).map(Key => ({ Key })),
				Quiet: true,
			});
			if (result.Error?.length) {
				throw new Error(result.Error[0].Message || result.Error[0].Code || 'Failed to delete cloud folder');
			}
		}
	}

	public async moveFile(sourceKey: string, destinationFolderPrefix: string, overwrite: boolean) {
		const source = sourceKey.replace(/^\/+/, '');
		const destinationFolder = normalizeRelativePrefix(destinationFolderPrefix);
		const fileName = cloudFileNameFromKey(source);
		if (!fileName) throw new Error('Invalid cloud file key');

		const destinationKey = destinationFolder + fileName;
		if (source === destinationKey) return;

		if (!overwrite && await this.fileExists(destinationKey)) {
			throw new Error('A cloud file with the same name already exists in the destination folder');
		}

		const fullSourceKey = this.rootPrefix_ + source;
		const fullDestinationKey = this.rootPrefix_ + destinationKey;
		const copySource = [
			`${this.config_.bucket}.cos.${this.config_.region}.myqcloud.com`,
			...fullSourceKey.split('/').map(segment => encodeURIComponent(segment)),
		].join('/');

		await this.cos_.putObjectCopy({
			Bucket: this.config_.bucket,
			Region: this.config_.region,
			Key: fullDestinationKey,
			CopySource: copySource,
		});

		await this.cos_.deleteObject({
			Bucket: this.config_.bucket,
			Region: this.config_.region,
			Key: fullSourceKey,
		});
	}
}
