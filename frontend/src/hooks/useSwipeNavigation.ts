import { useRef, useCallback, useState, useEffect } from 'react';
import { useCalendarStore } from '@/stores/calendarStore';

/** Duration of the slide that finishes (or reverts) a swipe */
export const SWIPE_ANIMATION_MS = 250;

/** Controls that keep their own touch handling; event cards are fine to swipe across */
const IGNORE_SELECTOR =
  'a, input, textarea, select, button:not([data-event-card]), [role="button"]:not([data-event-card])';

/** A flick this fast (px/ms) changes week even if it was short */
const FLICK_VELOCITY = 0.4;
const FLICK_MIN_DISTANCE_PX = 24;
const VELOCITY_SAMPLE_MS = 8;

/** If the week has not changed this long after a completed swipe, re-centre anyway */
const WEEK_CHANGE_TIMEOUT_MS = 600;

interface UseSwipeNavigationOptions {
  onPrevWeek?: () => void;
  onNextWeek?: () => void;
  /**
   * Distance in pixels that commits the week change on release (default: 100)
   */
  threshold?: number;
  /**
   * Movement before the gesture is classified as swipe or scroll (default: 10)
   */
  minMovement?: number;
  /**
   * Disable swipe navigation
   */
  isDisabled?: boolean;
  /**
   * Width of one week pane; the strip slides this far when a swipe completes
   */
  containerWidth?: number;
}

interface SwipeTracking {
  touchId: number;
  startX: number;
  startY: number;
  /** Offset applied to the strip (after edge resistance) */
  offsetX: number;
  lastX: number;
  lastTime: number;
  velocityX: number;
  isSwiping: boolean;
}

function findTouch(list: TouchList, id: number): Touch | null {
  for (let i = 0; i < list.length; i++) {
    if (list[i].identifier === id) return list[i];
  }
  return null;
}

/**
 * Horizontal swipe between weeks. The week strip follows the finger, then slides
 * the rest of the way (or back) on release.
 *
 * The first few pixels decide the gesture: mostly horizontal is a week swipe,
 * mostly vertical is left to the browser as a scroll and never moves the strip.
 * A long-press drag (moving or creating an event) takes over via `activeGesture`.
 */
export function useSwipeNavigation({
  onPrevWeek,
  onNextWeek,
  threshold = 100,
  minMovement = 10,
  isDisabled = false,
  containerWidth = 0,
}: UseSwipeNavigationOptions) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const trackingRef = useRef<SwipeTracking | null>(null);
  const animationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isAnimatingRef = useRef(false);
  /** Swipe finished sliding; waiting for the container to re-centre on the new week */
  const isAwaitingWeekChangeRef = useRef(false);
  const [offsetX, setOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isAnimating, setIsAnimatingState] = useState(false);

  const optionsRef = useRef({ onPrevWeek, onNextWeek, isDisabled, containerWidth, threshold, minMovement });
  useEffect(() => {
    optionsRef.current = { onPrevWeek, onNextWeek, isDisabled, containerWidth, threshold, minMovement };
  }, [onPrevWeek, onNextWeek, isDisabled, containerWidth, threshold, minMovement]);

  const setIsAnimating = useCallback((animating: boolean) => {
    isAnimatingRef.current = animating;
    setIsAnimatingState(animating);
  }, []);

  /** Slide the strip to `targetOffset`, then run `onDone` */
  const animateTo = useCallback(
    (targetOffset: number, onDone?: () => void) => {
      if (animationTimerRef.current) clearTimeout(animationTimerRef.current);
      setIsDragging(false);
      setIsAnimating(true);
      setOffsetX(targetOffset);
      animationTimerRef.current = setTimeout(() => {
        animationTimerRef.current = null;
        setIsAnimating(false);
        onDone?.();
      }, SWIPE_ANIMATION_MS);
    },
    [setIsAnimating]
  );

  /** Snap back to the centre pane without animating (used when the week changes) */
  const resetSwipeState = useCallback(() => {
    if (animationTimerRef.current) {
      clearTimeout(animationTimerRef.current);
      animationTimerRef.current = null;
    }
    trackingRef.current = null;
    isAwaitingWeekChangeRef.current = false;
    setOffsetX(0);
    setIsDragging(false);
    setIsAnimating(false);
  }, [setIsAnimating]);

  /** Give up the current swipe and slide back to the current week */
  const abortSwipe = useCallback(() => {
    const tracking = trackingRef.current;
    trackingRef.current = null;
    if (tracking?.isSwiping) animateTo(0);
  }, [animateTo]);

  const handleTouchStart = useCallback((e: TouchEvent) => {
    const { isDisabled, onPrevWeek, onNextWeek } = optionsRef.current;

    if (trackingRef.current) {
      // A second finger: not a swipe any more
      abortSwipe();
      return;
    }
    if (isDisabled || (!onPrevWeek && !onNextWeek)) return;
    if (isAnimatingRef.current || isAwaitingWeekChangeRef.current || e.touches.length !== 1) return;
    if (useCalendarStore.getState().activeGesture !== 'none') return;
    if ((e.target as HTMLElement).closest(IGNORE_SELECTOR)) return;

    const touch = e.touches[0];
    trackingRef.current = {
      touchId: touch.identifier,
      startX: touch.clientX,
      startY: touch.clientY,
      offsetX: 0,
      lastX: touch.clientX,
      lastTime: e.timeStamp,
      velocityX: 0,
      isSwiping: false,
    };
  }, [abortSwipe]);

  const handleTouchMove = useCallback(
    (e: TouchEvent) => {
      const tracking = trackingRef.current;
      if (!tracking) return;

      const touch = findTouch(e.touches, tracking.touchId);
      if (!touch || useCalendarStore.getState().activeGesture !== 'none') {
        abortSwipe();
        return;
      }

      const { onPrevWeek, onNextWeek, minMovement } = optionsRef.current;
      const deltaX = touch.clientX - tracking.startX;
      const deltaY = touch.clientY - tracking.startY;

      if (!tracking.isSwiping) {
        if (Math.hypot(deltaX, deltaY) < minMovement) return;

        if (Math.abs(deltaX) <= Math.abs(deltaY)) {
          // Vertical: the browser scrolls, and this touch never becomes a swipe
          trackingRef.current = null;
          return;
        }

        tracking.isSwiping = true;
        setIsDragging(true);
      }

      if (e.cancelable) e.preventDefault();

      // Sample velocity over at least a frame; events that arrive closer together
      // than that would turn a slow drag into a huge spike
      const elapsed = e.timeStamp - tracking.lastTime;
      if (elapsed >= VELOCITY_SAMPLE_MS) {
        const instantVelocity = (touch.clientX - tracking.lastX) / elapsed;
        tracking.velocityX = tracking.velocityX * 0.4 + instantVelocity * 0.6;
        tracking.lastX = touch.clientX;
        tracking.lastTime = e.timeStamp;
      }

      // Rubber-band when there is no week to go to in that direction
      const hasTarget = deltaX > 0 ? !!onPrevWeek : !!onNextWeek;
      tracking.offsetX = hasTarget ? deltaX : deltaX * 0.25;
      setOffsetX(tracking.offsetX);
    },
    [abortSwipe]
  );

  const handleTouchEnd = useCallback(
    (e: TouchEvent) => {
      const tracking = trackingRef.current;
      if (!tracking || !findTouch(e.changedTouches, tracking.touchId)) return;
      trackingRef.current = null;
      if (!tracking.isSwiping) return;

      const { onPrevWeek, onNextWeek, containerWidth, threshold } = optionsRef.current;
      const width = containerWidth || containerRef.current?.offsetWidth || window.innerWidth;
      const distance = Math.abs(tracking.offsetX);
      const direction = tracking.offsetX > 0 ? 1 : -1;
      const goToWeek = direction > 0 ? onPrevWeek : onNextWeek;

      const isFlick =
        distance >= FLICK_MIN_DISTANCE_PX &&
        Math.abs(tracking.velocityX) >= FLICK_VELOCITY &&
        Math.sign(tracking.velocityX) === direction;
      const isCommitted = distance >= Math.min(threshold, width / 3) || isFlick;

      if (goToWeek && isCommitted && e.type === 'touchend') {
        // Slide the neighbouring week fully into view, then make it the current one.
        // The offset stays put until the container sees the new date and re-centres.
        animateTo(direction * width, () => {
          isAwaitingWeekChangeRef.current = true;
          goToWeek();
          animationTimerRef.current = setTimeout(resetSwipeState, WEEK_CHANGE_TIMEOUT_MS);
        });
      } else {
        animateTo(0);
      }
    },
    [animateTo, resetSwipeState]
  );

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    element.addEventListener('touchstart', handleTouchStart, { passive: true });
    element.addEventListener('touchmove', handleTouchMove, { passive: false });
    element.addEventListener('touchend', handleTouchEnd, { passive: true });
    element.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      element.removeEventListener('touchstart', handleTouchStart);
      element.removeEventListener('touchmove', handleTouchMove);
      element.removeEventListener('touchend', handleTouchEnd);
      element.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [handleTouchStart, handleTouchMove, handleTouchEnd]);

  useEffect(() => {
    return () => {
      if (animationTimerRef.current) clearTimeout(animationTimerRef.current);
    };
  }, []);

  const containerRefCallback = useCallback((element: HTMLDivElement | null) => {
    containerRef.current = element;
  }, []);

  return {
    offsetX,
    isDragging,
    isAnimating,
    resetSwipeState,
    containerRef: containerRefCallback,
  };
}
