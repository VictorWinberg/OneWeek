import { useCallback, useEffect, useRef, useState } from 'react';
import { useCalendarStore } from '@/stores/calendarStore';
import { getIsEffectivelyLocked } from '@/hooks/useEffectiveCalendarLock';
import {
  clientYToColumnOffset,
  minuteRangeToTimeStrings,
  normalizeMinuteRange,
  yOffsetToSnappedMinutes,
} from '@/utils/timeGridUtils';

const DRAG_THRESHOLD_PX = 5;

function endPressUnlockAfterDrag() {
  const { isCalendarLocked, isPressUnlockActive, pressUnlockDropPending } =
    useCalendarStore.getState();
  if (!isCalendarLocked || (!isPressUnlockActive && !pressUnlockDropPending)) return;

  useCalendarStore.getState().setPressUnlockActive(false);
  useCalendarStore.setState({ pressUnlockDropPending: false });
}

export interface DragCreateSelection {
  date: Date;
  startMinutes: number;
  endMinutes: number;
}

interface UseHourViewDragCreateOptions {
  pixelsPerHour: number;
  onCreateEventForDate?: (
    date: Date,
    calendarId?: string,
    startTime?: string,
    endTime?: string
  ) => void;
  /** Called on tap (no meaningful drag) — e.g. 1-hour slot click */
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
  /** Waiting for press-and-hold unlock before drag-create can start */
  awaitingUnlock: boolean;
}

export function useHourViewDragCreate({
  pixelsPerHour,
  onCreateEventForDate,
  onTapSlot,
  isDragBlocked = false,
}: UseHourViewDragCreateOptions) {
  const [selection, setSelection] = useState<DragCreateSelection | null>(null);
  const [isDragCreating, setIsDragCreating] = useState(false);
  const setHourViewDragCreating = useCalendarStore((s) => s.setHourViewDragCreating);
  const activeDragRef = useRef<ActiveDrag | null>(null);
  const pixelsPerHourRef = useRef(pixelsPerHour);
  const onCreateRef = useRef(onCreateEventForDate);
  const onTapSlotRef = useRef(onTapSlot);
  const isDragBlockedRef = useRef(isDragBlocked);

  useEffect(() => {
    pixelsPerHourRef.current = pixelsPerHour;
    onCreateRef.current = onCreateEventForDate;
    onTapSlotRef.current = onTapSlot;
    isDragBlockedRef.current = isDragBlocked;
  }, [pixelsPerHour, onCreateEventForDate, onTapSlot, isDragBlocked]);

  const clientYToMinutes = useCallback((clientY: number, columnEl: HTMLElement) => {
    const yOffset = clientYToColumnOffset(clientY, columnEl);
    return yOffsetToSnappedMinutes(yOffset, pixelsPerHourRef.current);
  }, []);

  const setDragCreating = useCallback(
    (creating: boolean) => {
      setIsDragCreating((prev) => (prev === creating ? prev : creating));
      const current = useCalendarStore.getState().isHourViewDragCreating;
      if (current !== creating) {
        setHourViewDragCreating(creating);
      }
    },
    [setHourViewDragCreating]
  );

  const finishDrag = useCallback((drag: ActiveDrag, endClientY: number) => {
    const rawEndMinutes = clientYToMinutes(endClientY, drag.columnEl);

    if (!drag.didExceedThreshold) {
      onTapSlotRef.current?.(drag.date, drag.startMinutes);
      return;
    }

    const { startMinutes, endMinutes } = normalizeMinuteRange(drag.startMinutes, rawEndMinutes);
    const { startTime, endTime } = minuteRangeToTimeStrings(startMinutes, endMinutes);
    onCreateRef.current?.(drag.date, undefined, startTime, endTime);
  }, [clientYToMinutes]);

  const handlePointerDownCapture = useCallback(
    (date: Date) => (e: React.PointerEvent<HTMLDivElement>) => {
      if (isDragBlockedRef.current || !onCreateRef.current) return;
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
        awaitingUnlock: getIsEffectivelyLocked(),
      };
    },
    [clientYToMinutes]
  );

  const isCreateEnabled = onCreateEventForDate != null;

  useEffect(() => {
    if (!isCreateEnabled) return;

    const handlePointerMove = (e: PointerEvent) => {
      const drag = activeDragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;

      if (drag.awaitingUnlock) {
        if (getIsEffectivelyLocked()) return;
        drag.awaitingUnlock = false;
      }

      const deltaY = Math.abs(e.clientY - drag.startClientY);
      if (!drag.didExceedThreshold && deltaY >= DRAG_THRESHOLD_PX) {
        drag.didExceedThreshold = true;
        setDragCreating(true);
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

      if (!drag.awaitingUnlock) {
        finishDrag(drag, e.clientY);
      } else if (!getIsEffectivelyLocked()) {
        onTapSlotRef.current?.(drag.date, drag.startMinutes);
      }

      activeDragRef.current = null;
      setSelection(null);
      setDragCreating(false);
      endPressUnlockAfterDrag();
    };

    const handlePointerCancel = (e: PointerEvent) => {
      const drag = activeDragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;

      activeDragRef.current = null;
      setSelection(null);
      setDragCreating(false);
      endPressUnlockAfterDrag();
    };

    document.addEventListener('pointermove', handlePointerMove, { passive: false });
    document.addEventListener('pointerup', handlePointerUp);
    document.addEventListener('pointercancel', handlePointerCancel);

    return () => {
      document.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerup', handlePointerUp);
      document.removeEventListener('pointercancel', handlePointerCancel);
      activeDragRef.current = null;
      setSelection(null);
      setIsDragCreating(false);
      if (useCalendarStore.getState().isHourViewDragCreating) {
        setHourViewDragCreating(false);
      }
    };
  }, [isCreateEnabled, clientYToMinutes, finishDrag, setDragCreating, setHourViewDragCreating]);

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
