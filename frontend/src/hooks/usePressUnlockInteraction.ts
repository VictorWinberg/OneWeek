import { useEffect, useRef, useCallback } from 'react';
import { useCalendarStore } from '@/stores/calendarStore';
import { useAppContext } from '@/contexts/AppContext';

const HOLD_DURATION_MS = 300;
const MOVEMENT_THRESHOLD_PX = 8;

const IGNORE_SELECTOR =
  'button:not([data-event-card]), a, input, textarea, select, [role="button"]:not([data-event-card])';

interface UsePressUnlockInteractionOptions {
  /** Called when press-unlock activates (e.g. reset pending swipe offset) */
  onUnlock?: () => void;
}

function getBlockIdUnderPointer(clientX: number, clientY: number): string | null {
  const element = document.elementFromPoint(clientX, clientY);
  const card = element?.closest('[data-event-card]');
  if (!card) return null;
  const blockId = card.getAttribute('data-block-id');
  return blockId || null;
}

function shouldIgnoreTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return true;
  if (target.closest(IGNORE_SELECTOR)) return true;
  return false;
}

/**
 * While the calendar is locked, holding pointer/touch still for 300ms unlocks it
 * for the current gesture. If the pointer is over an event, that event enters
 * hold/drag state. Releasing pointer locks the calendar again.
 *
 * Returns a ref callback — attach it to the week/content container element.
 */
export function usePressUnlockInteraction({ onUnlock }: UsePressUnlockInteractionOptions = {}) {
  const { setHolding, setActiveBlock } = useAppContext();
  const setPressUnlockActive = useCalendarStore((s) => s.setPressUnlockActive);
  const onUnlockRef = useRef(onUnlock);

  useEffect(() => {
    onUnlockRef.current = onUnlock;
  }, [onUnlock]);

  const sessionRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    holdTimer: ReturnType<typeof setTimeout> | null;
    unlocked: boolean;
  } | null>(null);

  const setPressUnlockActiveRef = useRef(setPressUnlockActive);
  const setHoldingRef = useRef(setHolding);
  const setActiveBlockRef = useRef(setActiveBlock);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setPressUnlockActiveRef.current = setPressUnlockActive;
    setHoldingRef.current = setHolding;
    setActiveBlockRef.current = setActiveBlock;
  }, [setPressUnlockActive, setHolding, setActiveBlock]);

  const endSession = useCallback(() => {
    const session = sessionRef.current;
    if (session?.holdTimer) {
      clearTimeout(session.holdTimer);
    }
    sessionRef.current = null;
    setPressUnlockActiveRef.current(false);
    useCalendarStore.setState({ pressUnlockDropPending: false, isHourViewDragCreating: false });
    setHoldingRef.current(null);
    setActiveBlockRef.current(null);
  }, []);

  const cancelPendingHold = useCallback(() => {
    const session = sessionRef.current;
    if (!session || session.unlocked) return;
    if (session.holdTimer) {
      clearTimeout(session.holdTimer);
    }
    sessionRef.current = null;
  }, []);

  const elementRefCallback = useCallback(
    (element: HTMLElement | null) => {
      cleanupRef.current?.();
      cleanupRef.current = null;

      if (!element) return;

      const handlePointerDown = (e: PointerEvent) => {
        if (!useCalendarStore.getState().isCalendarLocked) return;
        if (e.button !== 0) return;
        if (shouldIgnoreTarget(e.target)) return;

        cancelPendingHold();

        const holdTimer = setTimeout(() => {
          const session = sessionRef.current;
          if (!session || session.unlocked) return;

          session.unlocked = true;
          setPressUnlockActiveRef.current(true);
          onUnlockRef.current?.();

          const blockId = getBlockIdUnderPointer(session.startX, session.startY);
          if (blockId) {
            setHoldingRef.current(blockId);
          }
        }, HOLD_DURATION_MS);

        sessionRef.current = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          holdTimer,
          unlocked: false,
        };
      };

      const handlePointerMove = (e: PointerEvent) => {
        const session = sessionRef.current;
        if (!session || e.pointerId !== session.pointerId) return;

        const deltaX = Math.abs(e.clientX - session.startX);
        const deltaY = Math.abs(e.clientY - session.startY);
        const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);

        if (!session.unlocked && distance > MOVEMENT_THRESHOLD_PX) {
          cancelPendingHold();
          return;
        }

        if (session.unlocked && useCalendarStore.getState().isPressUnlockActive) {
          const blockId = getBlockIdUnderPointer(e.clientX, e.clientY);
          if (blockId) {
            setHoldingRef.current(blockId);
          }
        }
      };

      const scheduleEndSession = () => {
        // Run after dnd-kit / drag-create pointerup handlers on the same event
        queueMicrotask(() => {
          endSession();
        });
      };

      const handlePointerUp = (e: PointerEvent) => {
        const session = sessionRef.current;
        if (!session || e.pointerId !== session.pointerId) return;

        if (!session.unlocked) {
          endSession();
          return;
        }

        scheduleEndSession();
      };

      const handlePointerCancel = (e: PointerEvent) => {
        const session = sessionRef.current;
        if (!session || e.pointerId !== session.pointerId) return;

        if (!session.unlocked) {
          endSession();
          return;
        }

        scheduleEndSession();
      };

      element.addEventListener('pointerdown', handlePointerDown);
      element.addEventListener('pointermove', handlePointerMove);
      element.addEventListener('pointerup', handlePointerUp);
      element.addEventListener('pointercancel', handlePointerCancel);

      cleanupRef.current = () => {
        element.removeEventListener('pointerdown', handlePointerDown);
        element.removeEventListener('pointermove', handlePointerMove);
        element.removeEventListener('pointerup', handlePointerUp);
        element.removeEventListener('pointercancel', handlePointerCancel);
        cancelPendingHold();
        endSession();
      };
    },
    [cancelPendingHold, endSession]
  );

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
    };
  }, []);

  return elementRefCallback;
}
