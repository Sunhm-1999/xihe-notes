
import * as React from 'react';
import { _ } from '@joplin/lib/locale';
import { JoplinsChevronDownIcon, JoplinsChevronRightIcon } from '../../joplinsIcons';

interface Props {
	onClick: ()=> void;
	advancedSettingsVisible: boolean;
	'aria-controls': string;
}

const ToggleAdvancedSettingsButton: React.FunctionComponent<Props> = props => {
	const Icon = props.advancedSettingsVisible ? JoplinsChevronDownIcon : JoplinsChevronRightIcon;
	return (
		<div className='advanced-settings'>
			<button
				type='button'
				className='toggle'
				onClick={props.onClick}
				aria-controls={props['aria-controls']}
				aria-expanded={props.advancedSettingsVisible}
			>
				<Icon className='icon'/>
				<span>{props.advancedSettingsVisible ? _('Hide Advanced Settings') : _('Show Advanced Settings')}</span>
			</button>
		</div>
	);
};
export default ToggleAdvancedSettingsButton;
