/**
 * Custom hook for drag and drop functionality
 * Encapsulates drag state management and event handling
 */

import { useCallback, useRef, useEffect } from 'react';
import { useSensor, useSensors, PointerSensor, TouchSensor } from '@dnd-kit/core';
import type { DragEndEvent, DragStartEvent } from '@dnd-kit/core';
import type { Block } from '@/types';
import { findBlockById } from '@/services/calendarNormalizer';
import { handleDragDrop, type EventMutations, type FullDropData } from '@/utils/dragAndDrop';
import { useAppContext } from '@/contexts/AppContext';
import { useCalendarStore } from '@/stores/calendarStore';
import { getIsEffectivelyLocked } from '@/hooks/useEffectiveCalendarLock';
import {
  CALENDAR_PRESS_UNLOCK_HOLD_MS,
  CALENDAR_PRESS_UNLOCK_MOVEMENT_TOLERANCE_PX,
} from '@/constants/calendarInteraction';

export interface UseDragAndDropOptions {
  blocks: Block[];
  mutations: EventMutations;
  isMobile?: boolean;
}

export interface UseDragAndDropResult {
  handleDragStart: (event: DragStartEvent) => void;
  handleDragEnd: (event: DragEndEvent) => Promise<void>;
  sensors: ReturnType<typeof useSensors>;
}

/**
 * Custom hook for managing drag and drop state and handlers
 */
export function useDragAndDrop({ blocks, mutations, isMobile = false }: UseDragAndDropOptions): UseDragAndDropResult {
  const { holdingBlockId, setHolding, setActiveBlock } = useAppContext();
  const setPressUnlockActive = useCalendarStore((s) => s.setPressUnlockActive);
  const isCalendarLocked = useCalendarStore((s) => s.isCalendarLocked);
  // Use ref to access current holdingBlockId synchronously in handleDragStart
  const holdingBlockIdRef = useRef<string | null>(null);
  /** Set in handleDragStart only when drag was allowed (not effectively locked) */
  const dragAllowedRef = useRef(false);

  // Keep ref in sync with state
  useEffect(() => {
    holdingBlockIdRef.current = holdingBlockId;
  }, [holdingBlockId]);

  // When locked, require the same hold delay as press-unlock so drag can start in one gesture
  const lockedActivation = {
    delay: CALENDAR_PRESS_UNLOCK_HOLD_MS,
    tolerance: isMobile ? 5 : CALENDAR_PRESS_UNLOCK_MOVEMENT_TOLERANCE_PX,
  } as const;
  const unlockedActivation = {
    distance: isMobile ? 3 : 8,
  } as const;

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: isCalendarLocked ? lockedActivation : unlockedActivation,
    }),
    ...(isMobile
      ? [
          useSensor(TouchSensor, {
            activationConstraint: isCalendarLocked
              ? lockedActivation
              : { delay: 150, tolerance: 5 },
          }),
        ]
      : [])
  );

  /**
   * Handle drag start - find and set the active block
   * On mobile, require hold state before allowing drag
   */
  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      dragAllowedRef.current = false;

      if (getIsEffectivelyLocked()) {
        return;
      }

      const blockId = String(event.active.id);
      const block = findBlockById(blocks, blockId);

      if (!block) {
        return;
      }

      // On mobile, require hold state before allowing drag
      if (isMobile) {
        const currentHoldingBlockId = holdingBlockIdRef.current;
        if (currentHoldingBlockId !== blockId) {
          const { isPressUnlockActive, pressUnlockBlockId } = useCalendarStore.getState();
          // Press-unlock sets holding via React state; block id is also in the store for sync reads
          if (!(isPressUnlockActive && pressUnlockBlockId === blockId)) {
            return;
          }
        }
      }

      dragAllowedRef.current = true;
      setActiveBlock(block);
    },
    [blocks, isMobile, setActiveBlock]
  );

  /**
   * Handle drag end - process the drop and update event times
   */
  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      const blockId = String(event.active.id);
      const { isCalendarLocked, isPressUnlockActive, pressUnlockDropPending } =
        useCalendarStore.getState();
      const allowDrop =
        dragAllowedRef.current &&
        (!isCalendarLocked || isPressUnlockActive || pressUnlockDropPending);
      dragAllowedRef.current = false;

      setActiveBlock(null);
      setHolding(null);
      setPressUnlockActive(false);
      useCalendarStore.setState({ pressUnlockDropPending: false, pressUnlockBlockId: null });

      if (!allowDrop) return;

      if (!event.over) return;

      const dropData = event.over.data.current as FullDropData | undefined;

      if (!dropData) return;

      const block = findBlockById(blocks, blockId);
      if (!block) return;

      await handleDragDrop(block, dropData, mutations);
    },
    [blocks, mutations, setActiveBlock, setHolding, setPressUnlockActive]
  );

  return {
    handleDragStart,
    handleDragEnd,
    sensors,
  };
}

/**
 * Simplified hook for desktop-only drag and drop
 */
export function useDesktopDragAndDrop(blocks: Block[], mutations: EventMutations): UseDragAndDropResult {
  return useDragAndDrop({ blocks, mutations, isMobile: false });
}

/**
 * Simplified hook for mobile drag and drop
 */
export function useMobileDragAndDrop(blocks: Block[], mutations: EventMutations): UseDragAndDropResult {
  return useDragAndDrop({ blocks, mutations, isMobile: true });
}
