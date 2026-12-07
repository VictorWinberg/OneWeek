import { formatTimeString } from '@/utils/timeUtils';

export const TIME_GRID_SNAP_MINUTES = 15;
export const TIME_GRID_MIN_DURATION_MINUTES = 15;
export const MINUTES_PER_DAY = 24 * 60;

/**
 * Convert a Y offset within a time column to snapped minutes from midnight.
 * `snap` picks the nearest grid line ('round') or the one above the offset ('floor').
 */
export function yOffsetToSnappedMinutes(
  yOffset: number,
  pixelsPerHour: number,
  snapMinutes: number = TIME_GRID_SNAP_MINUTES,
  snap: 'round' | 'floor' = 'round'
): number {
  const clampedY = Math.max(0, yOffset);
  const totalMinutes = (clampedY / pixelsPerHour) * 60;
  const snapped = Math[snap](totalMinutes / snapMinutes) * snapMinutes;
  return Math.max(0, Math.min(snapped, MINUTES_PER_DAY - snapMinutes));
}

/**
 * Normalize a drag range to ordered start/end with minimum duration, capped at end of day.
 */
export function normalizeMinuteRange(
  startMinutes: number,
  endMinutes: number,
  minDurationMinutes: number = TIME_GRID_MIN_DURATION_MINUTES
): { startMinutes: number; endMinutes: number } {
  let start = Math.min(startMinutes, endMinutes);
  let end = Math.max(startMinutes, endMinutes);

  if (end - start < minDurationMinutes) {
    end = start + minDurationMinutes;
  }

  if (end > MINUTES_PER_DAY) {
    end = MINUTES_PER_DAY;
    start = Math.max(0, end - minDurationMinutes);
  }

  return { startMinutes: start, endMinutes: end };
}

/**
 * Convert minute offsets to HH:MM strings for event creation.
 */
export function minuteRangeToTimeStrings(startMinutes: number, endMinutes: number): {
  startTime: string;
  endTime: string;
} {
  const startHour = Math.floor(startMinutes / 60);
  const startMinute = startMinutes % 60;
  const endHour = Math.floor(endMinutes / 60);
  const endMinute = endMinutes % 60;
  return {
    startTime: formatTimeString(startHour, startMinute),
    endTime: formatTimeString(endHour, endMinute),
  };
}

/**
 * Get client Y relative to a column element, clamped to column height.
 */
export function clientYToColumnOffset(clientY: number, columnEl: HTMLElement): number {
  const rect = columnEl.getBoundingClientRect();
  return Math.max(0, Math.min(clientY - rect.top, rect.height));
}
