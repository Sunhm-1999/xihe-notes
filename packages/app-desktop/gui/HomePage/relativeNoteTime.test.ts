import { _ } from '@joplin/lib/locale';
import time from '@joplin/lib/time';
import relativeNoteTime from './relativeNoteTime';

describe('relativeNoteTime', () => {
	const now = new Date(2026, 11, 21, 10, 0, 0).getTime();
	const minute = 60 * 1000;
	const hour = 60 * minute;

	it('describes recent timestamps in relative terms', () => {
		expect(relativeNoteTime(now - 30 * 1000, now)).toBe(_('Just now'));
		expect(relativeNoteTime(now - 5 * minute, now)).toBe(_('%d min ago', 5));
		expect(relativeNoteTime(now - 3 * hour, now)).toBe(_('%d h ago', 3));
	});

	it('uses an absolute date after one day', () => {
		const timestamp = now - 30 * hour;
		expect(relativeNoteTime(timestamp, now)).toBe(time.formatMsToLocal(timestamp, 'YYYY-MM-DD'));
	});

	it('treats future timestamps as just now', () => {
		expect(relativeNoteTime(now + hour, now)).toBe(_('Just now'));
	});
});
