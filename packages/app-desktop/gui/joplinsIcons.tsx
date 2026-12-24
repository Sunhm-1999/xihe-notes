import * as React from 'react';

// Shared 20px/1.7px rounded line grid; colour comes from currentColor.
export interface IconProps {
	className?: string;
}

interface IconBaseProps extends IconProps {
	children: React.ReactNode;
}

const IconBase = ({ className, children }: IconBaseProps) => {
	return <svg
		className={`joplins-icon ${className ?? ''}`}
		width='1em'
		height='1em'
		viewBox='0 0 20 20'
		fill='none'
		stroke='currentColor'
		strokeWidth={1.7}
		strokeLinecap='round'
		strokeLinejoin='round'
		aria-hidden='true'
		focusable='false'
	>
		{children}
	</svg>;
};

export const JoplinsHomeIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<path d='M2.6 9.7 10 3.1l7.4 6.6'/>
		<path d='M4.9 8.7v7.1c0 .9.7 1.6 1.6 1.6h7a1.6 1.6 0 0 0 1.6-1.6V8.7'/>
		<path d='M8.4 17.4v-3.2a1.6 1.6 0 0 1 3.2 0v3.2'/>
		<path d='M14.5 3.1c1.8-.4 2.9.3 3.2 2.1-1.8.4-2.9-.3-3.2-2.1Z' fill='currentColor' stroke='none'/>
	</IconBase>;
};

export const JoplinsCloudDriveIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<path d='M6.3 15.2h7.7c2 0 3.3-1.3 3.3-3.1 0-1.8-1.4-3.2-3.2-3.2h-.5A4.8 4.8 0 0 0 4.9 7.7 3.8 3.8 0 0 0 3 11.5c0 2.1 1.5 3.7 3.3 3.7Z'/>
		<path d='M7.7 11.2h4.7M7.7 13.2h3.3'/>
	</IconBase>;
};

export const JoplinsNotebooksIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<path d='M9.9 5.2C8 4 5.7 3.7 3.5 4.2v10.4c2.2-.5 4.5-.2 6.4.8 1.9-1 4.2-1.3 6.4-.8V4.2C14.1 3.7 11.8 4 9.9 5.2Z'/>
		<path d='M9.9 5.2v11.2'/>
	</IconBase>;
};

export const JoplinsNotebookIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<rect x='4.1' y='3.2' width='12' height='13.6' rx='2.2'/>
		<path d='M7.4 3.2v13.6'/>
		<path d='M11.5 3.2v5.1l1.6-1 1.6 1V3.2' fill='currentColor' stroke='none'/>
	</IconBase>;
};

export const JoplinsTrashIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<path d='M4 6.2h12'/>
		<path d='M7.6 6.2V4.9c0-.7.5-1.2 1.2-1.2h2.4c.7 0 1.2.5 1.2 1.2v1.3'/>
		<path d='M5.4 6.2l.7 9.1c.1.9.8 1.5 1.7 1.5h4.4c.9 0 1.6-.6 1.7-1.5l.7-9.1'/>
		<path d='M8.4 9v4.8M11.6 9v4.8'/>
	</IconBase>;
};

export const JoplinsTagIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<g transform='rotate(-15 10 10)'>
			<path d='M3.7 8.3 8.3 3.7c.3-.3.7-.5 1.2-.5h4.4c1.1 0 2 .9 2 2v4.4c0 .5-.2.9-.5 1.2l-4.6 4.6a1.8 1.8 0 0 1-2.5 0l-4.6-4.6a1.8 1.8 0 0 1 0-2.5Z'/>
			<circle cx='13.9' cy='6.1' r='.9' fill='currentColor' stroke='none'/>
		</g>
	</IconBase>;
};

export const JoplinsNoteIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<path d='M5.4 3.1h6.4l4.6 4.6v7.1c0 1.2-1 2.2-2.2 2.2H5.4c-1.2 0-2.2-1-2.2-2.2V5.3c0-1.2 1-2.2 2.2-2.2Z'/>
		<path d='M11.8 3.1v4.6h4.6'/>
		<path d='M6 3.3h1.6v5.3l-.8-.8-.8.8V3.3Z' fill='currentColor' stroke='none'/>
		<path d='M8.8 12.2h5.1M8.8 14.7h3.5'/>
	</IconBase>;
};

export const JoplinsTodoIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<rect x='3.4' y='3.4' width='13.2' height='13.2' rx='3.2'/>
		<path d='M6.7 10.1l2.1 2.1 4.5-4.6'/>
	</IconBase>;
};

export const JoplinsCloudFileIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<path d='M5.5 3.1h6.2l4.5 4.5v7.1c0 1.2-1 2.2-2.2 2.2H5.5c-1.2 0-2.2-1-2.2-2.2V5.3c0-1.2 1-2.2 2.2-2.2Z'/>
		<path d='M11.7 3.1v4.5h4.5'/>
		<path d='M7.1 14.7h5a1.6 1.6 0 0 0 .4-3.1 2.2 2.2 0 0 0-4.2-.4 1.7 1.7 0 0 0-1.6 1.7 1.8 1.8 0 0 0 .4 1.8Z'/>
	</IconBase>;
};

export const JoplinsFolderIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<path d='M3 6.5c0-1 .8-1.8 1.8-1.8h3.2l1.5 1.8h5.7c1 0 1.8.8 1.8 1.8v5.7c0 1-.8 1.8-1.8 1.8H4.8C3.8 15.8 3 15 3 14V6.5Z'/>
	</IconBase>;
};

export const JoplinsNewFolderIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<path d='M2.6 6.7c0-1 .7-1.7 1.7-1.7h3.2l1.5 1.7h5.6c1 0 1.7.7 1.7 1.7v5.6c0 1-.7 1.7-1.7 1.7H4.3c-1 0-1.7-.7-1.7-1.7V6.7Z'/>
		<path d='M10 11.2v3.2M8.4 12.8h3.2'/>
	</IconBase>;
};

export const JoplinsPlusIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<path d='M10 2.8v14.4M2.8 10h14.4'/>
	</IconBase>;
};

export const JoplinsCollapseAllIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<path d='M5.8 8.7 10 4.9l4.2 3.8'/>
		<path d='M5.8 15.1 10 11.3l4.2 3.8'/>
	</IconBase>;
};

export const JoplinsExpandAllIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<path d='M5.8 4.9 10 8.7l4.2-3.8'/>
		<path d='M5.8 11.3 10 15.1l4.2-3.8'/>
	</IconBase>;
};

export const JoplinsChevronRightIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<path d='M7.2 4.2 13 10l-5.8 5.8'/>
	</IconBase>;
};

export const JoplinsChevronDownIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<path d='M4.2 7.2 10 13l5.8-5.8'/>
	</IconBase>;
};

export const JoplinsEyeIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<path d='M2.7 10s2.5-4.2 7.3-4.2S17.3 10 17.3 10s-2.5 4.2-7.3 4.2S2.7 10 2.7 10Z'/>
		<circle cx='10' cy='10' r='2.2'/>
	</IconBase>;
};

export const JoplinsChevronLeftIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<path d='M12.8 4.2 7 10l5.8 5.8'/>
	</IconBase>;
};

export const JoplinsSettingsIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<path d='M3 5h4.4M12.2 5H17M3 10h4.9M11.9 10H17M3 15h5.8M13.8 15H17'/>
		<circle cx='9.8' cy='5' r='2.1'/>
		<circle cx='9.2' cy='10' r='2.1'/>
		<circle cx='11.1' cy='15' r='2.1'/>
	</IconBase>;
};

export const JoplinsAppWindowIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<rect x='2.8' y='3.4' width='14.4' height='13.2' rx='2.4'/>
		<path d='M2.8 7.4h14.4'/>
		<circle cx='5.5' cy='5.4' r='.7' fill='currentColor' stroke='none'/>
	</IconBase>;
};

export const JoplinsAppearanceIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<circle cx='10' cy='10' r='3.2'/>
		<path d='M10 2.4v1.7M10 15.9v1.7M2.4 10h1.7M15.9 10h1.7M4.6 4.6l1.2 1.2M14.2 14.2l1.2 1.2M15.4 4.6l-1.2 1.2M5.8 14.2l-1.2 1.2'/>
	</IconBase>;
};

export const JoplinsLockIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<rect x='4.3' y='8.4' width='11.4' height='8.1' rx='2.1'/>
		<path d='M6.9 8.4V6.5a3.1 3.1 0 0 1 6.2 0v1.9'/>
		<circle cx='10' cy='12.3' r='1.1'/>
		<path d='M10 13.4V15'/>
	</IconBase>;
};

export const JoplinsEditorIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<path d='M12.8 3.8c.5-.5 1.3-.5 1.8 0l1.6 1.6c.5.5.5 1.3 0 1.8l-8.1 8.1-4.1.7.7-4.1 8.1-8.1Z'/>
		<path d='m11.7 5.1 3.2 3.2'/>
	</IconBase>;
};

export const JoplinsHistoryIcon: React.FC<IconProps> = props => {
	return <IconBase {...props}>
		<path d='M4.3 6.8A7 7 0 1 1 4 11.6'/>
		<path d='M4.3 3.5v3.4h3.4'/>
		<path d='M10 6.4v4.1l2.8 1.7'/>
	</IconBase>;
};
