import { useCallback, useEffect, useRef, useState } from 'react';
import { useCalendarStore } from '@/stores/calendarStore';
import { hapticTick } from '@/utils/haptics';
import {
  DEFAULT_NEW_EVENT_MINUTES,
  LONG_PRESS_MS,
  LONG_PRESS_TOLERANCE_PX,
  MOUSE_DRAG_DISTANCE_PX,
} from '@/constants/calendarInteraction';
import {
  MINUTES_PER_DAY,
  clientYToColumnOffset,
  minuteRangeToTimeStrings,
  normalizeMinuteRange,
  yOffsetToSnappedMinutes,
} from '@/utils/timeGridUtils';

/** Clicks arriving this soon after a drag-create are leftovers of the same gesture */
const CLICK_SUPPRESS_MS = 400;

export interface DragCreateSelection {
  date: Date;
  startMinutes: number;
  endMinutes: number;
}

export interface DragCreatePreview {
  style: { top: string; height: string };
  startTime: string;
  endTime: string;
}

interface UseHourViewDragCreateOptions {
  pixelsPerHour: number;
  onCreateEventForDate?: (
    date: Date,
    calendarId?: string,
    startTime?: string,
    endTime?: string
  ) => void;
  /** Skip drag-create while moving an existing event */
  isDragBlocked?: boolean;
}

interface MouseDrag {
  date: Date;
  columnEl: HTMLElement;
  startClientY: number;
  anchorMinutes: number;
  pointerId: number;
  dragging: boolean;
}

interface TouchPress {
  date: Date;
  columnEl: HTMLElement;
  touchId: number;
  startX: number;
  startY: number;
  anchorMinutes: number;
  holdTimer: ReturnType<typeof setTimeout> | null;
  /** Long-press completed: this touch now owns the gesture */
  active: boolean;
  /** Finger has left the spot it was holding, so the slot follows it */
  resizing: boolean;
}

function findTouch(list: TouchList, id: number): Touch | null {
  for (let i = 0; i < list.length; i++) {
    if (list[i].identifier === id) return list[i];
  }
  return null;
}

/**
 * Creating events by dragging in the hour grid, Google Calendar style:
 * - touch: press and hold on empty space to drop a new slot there, then drag
 *   down (or up) to size it. Moving before the hold completes scrolls or swipes.
 * - mouse: press and drag to draw the slot.
 * A plain tap or click is left to the time slot's own onClick.
 */
export function useHourViewDragCreate({
  pixelsPerHour,
  onCreateEventForDate,
  isDragBlocked = false,
}: UseHourViewDragCreateOptions) {
  const [selection, setSelectionState] = useState<DragCreateSelection | null>(null);
  const selectionRef = useRef<DragCreateSelection | null>(null);
  const mouseDragRef = useRef<MouseDrag | null>(null);
  const touchPressRef = useRef<TouchPress | null>(null);
  const suppressClickUntilRef = useRef(0);

  const pixelsPerHourRef = useRef(pixelsPerHour);
  const onCreateRef = useRef(onCreateEventForDate);
  const isDragBlockedRef = useRef(isDragBlocked);

  useEffect(() => {
    pixelsPerHourRef.current = pixelsPerHour;
    onCreateRef.current = onCreateEventForDate;
    isDragBlockedRef.current = isDragBlocked;
  }, [pixelsPerHour, onCreateEventForDate, isDragBlocked]);

  const setSelection = useCallback((next: DragCreateSelection | null) => {
    selectionRef.current = next;
    setSelectionState(next);
  }, []);

  const clientYToMinutes = useCallback(
    (clientY: number, columnEl: HTMLElement, snap: 'round' | 'floor' = 'round') =>
      yOffsetToSnappedMinutes(
        clientYToColumnOffset(clientY, columnEl),
        pixelsPerHourRef.current,
        undefined,
        snap
      ),
    []
  );

  const beginGesture = useCallback(() => {
    useCalendarStore.getState().setActiveGesture('create');
  }, []);

  /** End the gesture; with `commit`, open the create panel for the selected range */
  const endGesture = useCallback(
    (commit: boolean) => {
      const finished = selectionRef.current;
      setSelection(null);
      if (useCalendarStore.getState().activeGesture === 'create') {
        useCalendarStore.getState().setActiveGesture('none');
      }
      if (!commit || !finished) return;

      suppressClickUntilRef.current = Date.now() + CLICK_SUPPRESS_MS;
      const { startTime, endTime } = minuteRangeToTimeStrings(finished.startMinutes, finished.endMinutes);
      onCreateRef.current?.(finished.date, undefined, startTime, endTime);
    },
    [setSelection]
  );

  const cancelTouchPress = useCallback(() => {
    const press = touchPressRef.current;
    if (!press) return;
    if (press.holdTimer) clearTimeout(press.holdTimer);
    touchPressRef.current = null;
    if (press.active) endGesture(false);
  }, [endGesture]);

  const canStart = useCallback((target: EventTarget) => {
    if (isDragBlockedRef.current || !onCreateRef.current) return false;
    if (useCalendarStore.getState().activeGesture !== 'none') return false;
    return !(target as HTMLElement).closest('[data-event-card]');
  }, []);

  // --- Mouse / pen: press and drag -------------------------------------------------

  const handlePointerDown = useCallback(
    (date: Date) => (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'touch' || e.button !== 0) return;
      if (!canStart(e.target)) return;

      const columnEl = e.currentTarget;
      mouseDragRef.current = {
        date,
        columnEl,
        startClientY: e.clientY,
        anchorMinutes: clientYToMinutes(e.clientY, columnEl),
        pointerId: e.pointerId,
        dragging: false,
      };
    },
    [canStart, clientYToMinutes]
  );

  // --- Touch: press and hold, then drag --------------------------------------------

  const handleTouchStart = useCallback(
    (date: Date) => (e: React.TouchEvent<HTMLDivElement>) => {
      cancelTouchPress();
      if (e.touches.length !== 1) return;
      if (!canStart(e.target)) return;

      const touch = e.touches[0];
      const columnEl = e.currentTarget;
      const press: TouchPress = {
        date,
        columnEl,
        touchId: touch.identifier,
        startX: touch.clientX,
        startY: touch.clientY,
        // Floor so the new slot starts at the line above the finger
        anchorMinutes: clientYToMinutes(touch.clientY, columnEl, 'floor'),
        holdTimer: null,
        active: false,
        resizing: false,
      };

      press.holdTimer = setTimeout(() => {
        press.holdTimer = null;
        if (touchPressRef.current !== press) return;
        if (isDragBlockedRef.current || useCalendarStore.getState().activeGesture !== 'none') {
          touchPressRef.current = null;
          return;
        }

        press.active = true;
        beginGesture();
        hapticTick();
        setSelection({
          date: press.date,
          startMinutes: press.anchorMinutes,
          endMinutes: Math.min(press.anchorMinutes + DEFAULT_NEW_EVENT_MINUTES, MINUTES_PER_DAY),
        });
      }, LONG_PRESS_MS);

      touchPressRef.current = press;
    },
    [beginGesture, canStart, cancelTouchPress, clientYToMinutes, setSelection]
  );

  const isCreateEnabled = onCreateEventForDate != null;

  useEffect(() => {
    if (!isCreateEnabled) return;

    const handlePointerMove = (e: PointerEvent) => {
      const drag = mouseDragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;

      if (!drag.dragging) {
        if (Math.abs(e.clientY - drag.startClientY) < MOUSE_DRAG_DISTANCE_PX) return;
        if (isDragBlockedRef.current || useCalendarStore.getState().activeGesture !== 'none') {
          mouseDragRef.current = null;
          return;
        }
        drag.dragging = true;
        beginGesture();
        try {
          drag.columnEl.setPointerCapture(e.pointerId);
        } catch {
          // ignore if capture fails
        }
      }

      e.preventDefault();
      const { startMinutes, endMinutes } = normalizeMinuteRange(
        drag.anchorMinutes,
        clientYToMinutes(e.clientY, drag.columnEl)
      );
      setSelection({ date: drag.date, startMinutes, endMinutes });
    };

    const handlePointerEnd = (e: PointerEvent) => {
      const drag = mouseDragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      mouseDragRef.current = null;
      if (drag.dragging) endGesture(e.type === 'pointerup');
    };

    const handleTouchMove = (e: TouchEvent) => {
      const press = touchPressRef.current;
      if (!press) return;

      const touch = findTouch(e.touches, press.touchId);
      if (!touch || e.touches.length > 1) {
        cancelTouchPress();
        return;
      }

      if (!press.active) {
        // Moved before the hold completed: this is a scroll or a week swipe
        if (Math.hypot(touch.clientX - press.startX, touch.clientY - press.startY) > LONG_PRESS_TOLERANCE_PX) {
          cancelTouchPress();
        }
        return;
      }

      // The gesture is ours now: keep the page from scrolling under the finger
      if (e.cancelable) e.preventDefault();

      if (!press.resizing) {
        if (Math.abs(touch.clientY - press.startY) < LONG_PRESS_TOLERANCE_PX) return;
        press.resizing = true;
      }

      const { startMinutes, endMinutes } = normalizeMinuteRange(
        press.anchorMinutes,
        clientYToMinutes(touch.clientY, press.columnEl)
      );
      setSelection({ date: press.date, startMinutes, endMinutes });
    };

    const handleTouchEnd = (e: TouchEvent) => {
      const press = touchPressRef.current;
      if (!press || !findTouch(e.changedTouches, press.touchId)) return;

      if (press.holdTimer) clearTimeout(press.holdTimer);
      touchPressRef.current = null;
      if (!press.active) return; // plain tap: the slot's onClick handles it

      // Stop the browser from following up with a synthetic click
      if (e.cancelable) e.preventDefault();
      endGesture(true);
    };

    const handleTouchCancel = () => cancelTouchPress();

    // Android fires contextmenu on long-press; it would cancel the touch
    const handleContextMenu = (e: Event) => {
      if (touchPressRef.current) e.preventDefault();
    };

    document.addEventListener('pointermove', handlePointerMove, { passive: false });
    document.addEventListener('pointerup', handlePointerEnd);
    document.addEventListener('pointercancel', handlePointerEnd);
    document.addEventListener('touchmove', handleTouchMove, { passive: false });
    document.addEventListener('touchend', handleTouchEnd, { passive: false });
    document.addEventListener('touchcancel', handleTouchCancel);
    document.addEventListener('contextmenu', handleContextMenu);

    return () => {
      document.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerup', handlePointerEnd);
      document.removeEventListener('pointercancel', handlePointerEnd);
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('touchend', handleTouchEnd);
      document.removeEventListener('touchcancel', handleTouchCancel);
      document.removeEventListener('contextmenu', handleContextMenu);
      mouseDragRef.current = null;
      cancelTouchPress();
      endGesture(false);
    };
  }, [isCreateEnabled, beginGesture, cancelTouchPress, clientYToMinutes, endGesture, setSelection]);

  /** Props for a day column element (its top edge must be 00:00) */
  const getColumnProps = useCallback(
    (date: Date) => ({
      onPointerDown: handlePointerDown(date),
      onTouchStart: handleTouchStart(date),
    }),
    [handlePointerDown, handleTouchStart]
  );

  /** True for a click that is only the tail end of a drag-create gesture */
  const shouldIgnoreClick = useCallback(() => Date.now() < suppressClickUntilRef.current, []);

  const getSelectionPreview = useCallback(
    (date: Date): DragCreatePreview | null => {
      if (!selection || selection.date.getTime() !== date.getTime()) return null;

      const top = (selection.startMinutes / 60) * pixelsPerHour;
      const height = ((selection.endMinutes - selection.startMinutes) / 60) * pixelsPerHour;
      return {
        style: {
          top: `${top}px`,
          height: `${Math.max(height, pixelsPerHour / 4)}px`,
        },
        ...minuteRangeToTimeStrings(selection.startMinutes, selection.endMinutes),
      };
    },
    [selection, pixelsPerHour]
  );

  return {
    isDragCreating: selection !== null,
    getColumnProps,
    getSelectionPreview,
    shouldIgnoreClick,
  };
}
