import shim from '@joplin/lib/shim';
import Button from '../../Button/Button';
import styled, { css } from 'styled-components';

interface StyleProps {
	theme: {
		backgroundColor2: string;
		backgroundColor: string;
		backgroundColorHover2: string;
		color2: string;
		color4: string;
		colorFaded: string;
		colorError2: string;
		colorFaded2: string;
		colorPublished2: string;
		colorWarn2: string;
		topRowHeight: number;
		mainPadding: number;
		fontSize: number;
		toolbarIconSize: number;
	};
	isConflictFolder?: boolean;
	isSpecialItem?: boolean;
	isPublished?: boolean;
	shareId?: string;
	selected?: boolean;
}

export const StyledRoot = styled.div`
	background-color: ${(props: StyleProps) => props.theme.backgroundColor2};
	width: 100%;
	height: 100%;
	overflow-x: hidden;
	overflow-y: hidden;
	display: inline-flex;
	flex-direction: column;
`;

export const StyledHeader = styled.div`
	height: 100%;
	flex: 1;
	box-sizing: border-box;
	padding: 0 ${(props: StyleProps) => props.theme.mainPadding}px;
	display: flex;
	align-items: center;
	user-select: none;
	cursor: default;
	transition: background 0.2s;
	&:hover {
		background: ${(props: StyleProps) => props.theme.backgroundColorHover2};
	}
`;

export const StyledHeaderIcon = styled.i`
	font-size: ${(props: StyleProps) => Math.round(props.theme.toolbarIconSize * 0.78)}px;
	color: ${(props: StyleProps) => props.theme.colorFaded};
	margin-right: 6px;
`;

export const StyledAllNotesIcon = styled(StyledHeaderIcon)`
	font-size: ${(props: StyleProps) => props.theme.toolbarIconSize * 0.8}px;
	color: ${(props: StyleProps) => props.theme.colorFaded2};
	margin-right: 8px;
`;

export const StyledHeaderLabel = styled.span`
	flex: 1;
	color: ${(props: StyleProps) => props.theme.colorFaded};
	font-family: var(--joplins-font-title);
	font-size: var(--joplins-type-meta);
	font-weight: 600;
`;

function listItemTextColor(props: StyleProps) {
	if (props.isConflictFolder) return props.theme.colorError2;
	if (props.isSpecialItem) return props.theme.colorFaded2;
	if (props.selected && props.isPublished) return props.theme.color2;
	if (props.isPublished) return props.theme.colorPublished2;
	if (props.shareId) return props.theme.colorWarn2;
	return props.theme.color2;
}

export const StyledListItemAnchor = styled.a`
	font-size: var(--joplins-type-body);
	text-decoration: none;
	color: ${(props: StyleProps) => listItemTextColor(props)};
	cursor: default;
	opacity: ${(props: StyleProps) => {
		// So that the conflicts folder and shared folders have sufficient contrast,
		// use an opacity of 1 even when unselected.
		const needsHigherContrast = props.isConflictFolder || props.isSpecialItem;
		return (props.selected || props.shareId || props.isPublished || needsHigherContrast) ? 1 : 0.8;
	}};
	white-space: nowrap;
	display: flex;
	flex: 1;
	align-items: center;
	user-select: none;
	height: 100%;

	/* A different background color is already used to indicate focus for sidebar list items. */
	&:focus-visible {
		outline: none;
	}
`;

export const StyledShareIcon = styled.i`
	margin-left: 8px;
`;

export const StyledAddButton = styled(Button)`
	border: none;
	padding-right: 15px;
	padding-top: 4px;
`;

// Workaround sidebar rendering bug on Linux Intel GPU.
// https://github.com/laurent22/joplin/issues/7506
export const StyledSpanFix = styled.span`
	${shim.isLinux() && css`
		position: relative;
	`}
`;
