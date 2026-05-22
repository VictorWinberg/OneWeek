import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clientYToColumnOffset,
  minuteRangeToTimeStrings,
  normalizeMinuteRange,
  yOffsetToSnappedMinutes,
} from '@/utils/timeGridUtils';

const DRAG_THRESHOLD_PX = 5;

export interface DragCreateSelection {
  date: Date;
  startMinutes: number;
  endMinutes: number;
}

interface UseHourViewDragCreateOptions {
  pixelsPerHour: number;
  isEnabled: boolean;
  onCreateEventForDate?: (
    date: Date,
    calendarId?: string,
    startTime?: string,
    endTime?: string
  ) => void;
  /** Called on tap (no meaningful drag) when unlocked — e.g. 1-hour slot click */
  onTapSlot?: (date: Date, startMinutes: number) => void;
  /** Skip drag-create while moving an existing event */
  isDragBlocked?: boolean;
}

interface ActiveDrag {
  date: Date;
  columnEl: HTMLElement;
  startClientY: number;
  startMinutes: number;
  pointerId: number;
  didExceedThreshold: boolean;
}

export function useHourViewDragCreate({
  pixelsPerHour,
  isEnabled,
  onCreateEventForDate,
  onTapSlot,
  isDragBlocked = false,
}: UseHourViewDragCreateOptions) {
  const [selection, setSelection] = useState<DragCreateSelection | null>(null);
  const [isDragCreating, setIsDragCreating] = useState(false);
  const activeDragRef = useRef<ActiveDrag | null>(null);

  const clientYToMinutes = useCallback(
    (clientY: number, columnEl: HTMLElement) => {
      const yOffset = clientYToColumnOffset(clientY, columnEl);
      return yOffsetToSnappedMinutes(yOffset, pixelsPerHour);
    },
    [pixelsPerHour]
  );

  const finishDrag = useCallback(
    (drag: ActiveDrag, endClientY: number) => {
      const rawEndMinutes = clientYToMinutes(endClientY, drag.columnEl);

      if (!drag.didExceedThreshold) {
        onTapSlot?.(drag.date, drag.startMinutes);
        return;
      }

      const { startMinutes, endMinutes } = normalizeMinuteRange(drag.startMinutes, rawEndMinutes);
      const { startTime, endTime } = minuteRangeToTimeStrings(startMinutes, endMinutes);
      onCreateEventForDate?.(drag.date, undefined, startTime, endTime);
    },
    [clientYToMinutes, onCreateEventForDate, onTapSlot]
  );

  const handlePointerDownCapture = useCallback(
    (date: Date) => (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isEnabled || isDragBlocked || !onCreateEventForDate) return;
      if (e.button !== 0) return;

      const target = e.target as HTMLElement;
      if (target.closest('[data-event-card]')) return;

      const columnEl = e.currentTarget;
      activeDragRef.current = {
        date,
        columnEl,
        startClientY: e.clientY,
        startMinutes: clientYToMinutes(e.clientY, columnEl),
        pointerId: e.pointerId,
        didExceedThreshold: false,
      };
    },
    [isEnabled, isDragBlocked, onCreateEventForDate, clientYToMinutes]
  );

  useEffect(() => {
    if (!isEnabled) return;

    const handlePointerMove = (e: PointerEvent) => {
      const drag = activeDragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;

      const deltaY = Math.abs(e.clientY - drag.startClientY);
      if (!drag.didExceedThreshold && deltaY >= DRAG_THRESHOLD_PX) {
        drag.didExceedThreshold = true;
        setIsDragCreating(true);
        try {
          drag.columnEl.setPointerCapture(e.pointerId);
        } catch {
          // ignore if capture fails
        }
      }

      if (!drag.didExceedThreshold) return;

      e.preventDefault();

      const currentMinutes = clientYToMinutes(e.clientY, drag.columnEl);
      const { startMinutes, endMinutes } = normalizeMinuteRange(drag.startMinutes, currentMinutes);
      setSelection({ date: drag.date, startMinutes, endMinutes });
    };

    const handlePointerUp = (e: PointerEvent) => {
      const drag = activeDragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;

      finishDrag(drag, e.clientY);
      activeDragRef.current = null;
      setSelection(null);
      setIsDragCreating(false);
    };

    const handlePointerCancel = (e: PointerEvent) => {
      const drag = activeDragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;

      activeDragRef.current = null;
      setSelection(null);
      setIsDragCreating(false);
    };

    document.addEventListener('pointermove', handlePointerMove, { passive: false });
    document.addEventListener('pointerup', handlePointerUp);
    document.addEventListener('pointercancel', handlePointerCancel);

    return () => {
      document.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerup', handlePointerUp);
      document.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [isEnabled, clientYToMinutes, finishDrag]);

  const getSelectionPreviewStyle = useCallback(
    (date: Date): { top: string; height: string } | null => {
      if (!selection || selection.date.getTime() !== date.getTime()) return null;

      const top = (selection.startMinutes / 60) * pixelsPerHour;
      const height = ((selection.endMinutes - selection.startMinutes) / 60) * pixelsPerHour;
      return {
        top: `${top}px`,
        height: `${Math.max(height, pixelsPerHour / 4)}px`,
      };
    },
    [selection, pixelsPerHour]
  );

  return {
    isDragCreating,
    handlePointerDownCapture,
    getSelectionPreviewStyle,
  };
}
