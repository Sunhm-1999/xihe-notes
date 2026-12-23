import { _ } from '@joplin/lib/locale';
import time from '@joplin/lib/time';

const minute = 60 * 1000;
const hour = 60 * minute;

export default function relativeNoteTime(timestamp: number, now: number = Date.now()) {
	const elapsed = Math.max(0, now - timestamp);

	if (elapsed < minute) return _('Just now');
	if (elapsed < hour) return _('%d min ago', Math.floor(elapsed / minute));
	if (elapsed < 24 * hour) return _('%d h ago', Math.floor(elapsed / hour));

	return time.formatMsToLocal(timestamp, 'YYYY-MM-DD');
}
