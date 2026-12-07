import { describe, it, expect } from 'vitest';
import {
  yOffsetToSnappedMinutes,
  normalizeMinuteRange,
  minuteRangeToTimeStrings,
  clientYToColumnOffset,
} from '@/utils/timeGridUtils';

describe('timeGridUtils', () => {
  describe('yOffsetToSnappedMinutes', () => {
    it('snaps to 15 minutes at 60px per hour', () => {
      expect(yOffsetToSnappedMinutes(60, 60)).toBe(60);
      expect(yOffsetToSnappedMinutes(67, 60)).toBe(60);
      expect(yOffsetToSnappedMinutes(68, 60)).toBe(75);
    });

    it('snaps to 15 minutes at 50px per hour', () => {
      expect(yOffsetToSnappedMinutes(50, 50)).toBe(60);
      expect(yOffsetToSnappedMinutes(56, 50)).toBe(60);
    });

    it('floors to the grid line above when asked', () => {
      expect(yOffsetToSnappedMinutes(74, 60, 15, 'floor')).toBe(60);
      expect(yOffsetToSnappedMinutes(75, 60, 15, 'floor')).toBe(75);
      expect(yOffsetToSnappedMinutes(74, 60, 15, 'round')).toBe(75);
    });
  });

  describe('normalizeMinuteRange', () => {
    it('orders reversed drag ranges', () => {
      expect(normalizeMinuteRange(120, 60)).toEqual({ startMinutes: 60, endMinutes: 120 });
    });

    it('enforces minimum 15-minute duration', () => {
      expect(normalizeMinuteRange(60, 60)).toEqual({ startMinutes: 60, endMinutes: 75 });
    });

    it('caps at end of day', () => {
      expect(normalizeMinuteRange(1425, 1430)).toEqual({ startMinutes: 1425, endMinutes: 1440 });
    });
  });

  describe('minuteRangeToTimeStrings', () => {
    it('formats start and end times', () => {
      expect(minuteRangeToTimeStrings(90, 150)).toEqual({
        startTime: '01:30',
        endTime: '02:30',
      });
    });
  });

  describe('clientYToColumnOffset', () => {
    it('clamps offset within column bounds', () => {
      const el = {
        getBoundingClientRect: () => ({ top: 100, height: 200 }),
      } as HTMLElement;

      expect(clientYToColumnOffset(50, el)).toBe(0);
      expect(clientYToColumnOffset(150, el)).toBe(50);
      expect(clientYToColumnOffset(400, el)).toBe(200);
    });
  });
});
