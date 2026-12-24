import * as React from 'react';
import Button, { ButtonLevel } from '../Button/Button';
import { _ } from '@joplin/lib/locale';
import { JoplinsChevronLeftIcon } from '../joplinsIcons';

interface Props {
	backButtonTitle?: string;
	hasChanges?: boolean;
	onCancelClick: ()=> void;
	onSaveClick?: ()=> void;
	onApplyClick?: ()=> void;
}

export default function ButtonBar(props: Props) {
	function renderOkButton() {
		if (!props.onSaveClick) return null;
		return <Button level={ButtonLevel.Primary} disabled={!props.hasChanges} onClick={props.onSaveClick} title={_('OK')}/>;
	}

	function renderApplyButton() {
		if (!props.onApplyClick) return null;
		return <Button level={ButtonLevel.Secondary} disabled={!props.hasChanges} onClick={props.onApplyClick} title={_('Apply')}/>;
	}

	return (
		<nav className='button-bar'>
			<div className='inner'>
				<Button
					onClick={props.onCancelClick}
					level={ButtonLevel.Secondary}
					icon={<JoplinsChevronLeftIcon/>}
					title={props.backButtonTitle ? props.backButtonTitle : _('Back')}
				/>
				{ (props.onApplyClick || props.onSaveClick) && (
					<div className='actions'>
						{renderApplyButton()}
						{renderOkButton()}
					</div>
				)}
			</div>
		</nav>
	);
}
