import * as React from 'react';
import {
	IconProps,
	JoplinsAppearanceIcon,
	JoplinsAppWindowIcon,
	JoplinsCloudDriveIcon,
	JoplinsEditorIcon,
	JoplinsFolderIcon,
	JoplinsHistoryIcon,
	JoplinsLockIcon,
	JoplinsNoteIcon,
	JoplinsSettingsIcon,
} from '../joplinsIcons';

const iconsBySectionName: Record<string, React.FC<IconProps>> = {
	general: JoplinsSettingsIcon,
	localVault: JoplinsFolderIcon,
	application: JoplinsAppWindowIcon,
	appearance: JoplinsAppearanceIcon,
	cloudDrive: JoplinsCloudDriveIcon,
	sync: JoplinsCloudDriveIcon,
	encryption: JoplinsLockIcon,
	noteLock: JoplinsLockIcon,
	editor: JoplinsEditorIcon,
	note: JoplinsNoteIcon,
	revisionService: JoplinsHistoryIcon,
};

interface Props extends IconProps {
	sectionName: string;
}

const SettingsSectionIcon: React.FC<Props> = ({ sectionName, className }) => {
	const Icon = iconsBySectionName[sectionName] ?? JoplinsSettingsIcon;
	return <Icon className={className}/>;
};

export default SettingsSectionIcon;
