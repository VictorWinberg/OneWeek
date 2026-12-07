/**
 * Custom hook for drag and drop functionality
 * Encapsulates drag state management and event handling
 */

import { useCallback } from 'react';
import { useSensor, useSensors, MouseSensor, TouchSensor } from '@dnd-kit/core';
import type { DragEndEvent, DragStartEvent } from '@dnd-kit/core';
import type { Block } from '@/types';
import { findBlockById } from '@/services/calendarNormalizer';
import { handleDragDrop, type EventMutations, type FullDropData } from '@/utils/dragAndDrop';
import { useAppContext } from '@/contexts/AppContext';
import { useCalendarStore } from '@/stores/calendarStore';
import { hapticTick } from '@/utils/haptics';
import {
  LONG_PRESS_MS,
  LONG_PRESS_TOLERANCE_PX,
  MOUSE_DRAG_DISTANCE_PX,
} from '@/constants/calendarInteraction';

/** A pick-up that is released within this distance is not a move */
const MIN_DROP_DISTANCE_PX = 4;

export interface UseDragAndDropOptions {
  blocks: Block[];
  mutations: EventMutations;
}

export interface UseDragAndDropResult {
  handleDragStart: (event: DragStartEvent) => void;
  handleDragEnd: (event: DragEndEvent) => Promise<void>;
  handleDragCancel: () => void;
  sensors: ReturnType<typeof useSensors>;
}

/**
 * Moving events, Google Calendar style:
 * - touch: press and hold an event to pick it up, then drag. A finger that moves
 *   before the hold completes scrolls the day or swipes the week instead.
 * - mouse: press and drag.
 *
 * Touch uses dnd-kit's TouchSensor (touch events), not PointerSensor: the browser
 * cancels pointer events as soon as it starts a native scroll, while a touchmove
 * can still be claimed once the hold has completed.
 */
export function useDragAndDrop({ blocks, mutations }: UseDragAndDropOptions): UseDragAndDropResult {
  const { setActiveBlock } = useAppContext();
  const setActiveGesture = useCalendarStore((s) => s.setActiveGesture);

  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: { distance: MOUSE_DRAG_DISTANCE_PX },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: LONG_PRESS_MS, tolerance: LONG_PRESS_TOLERANCE_PX },
    })
  );

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      const block = findBlockById(blocks, String(event.active.id));
      if (!block) return;

      setActiveGesture('move');
      setActiveBlock(block);
      if (event.activatorEvent.type.startsWith('touch')) {
        hapticTick();
      }
    },
    [blocks, setActiveBlock, setActiveGesture]
  );

  const handleDragCancel = useCallback(() => {
    setActiveBlock(null);
    setActiveGesture('none');
  }, [setActiveBlock, setActiveGesture]);

  /**
   * Handle drag end - process the drop and update event times
   */
  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      setActiveBlock(null);
      setActiveGesture('none');

      // Picked up and put straight back down: leave the event where it was
      if (Math.hypot(event.delta.x, event.delta.y) < MIN_DROP_DISTANCE_PX) return;

      if (!event.over) return;

      const dropData = event.over.data.current as FullDropData | undefined;
      if (!dropData) return;

      const block = findBlockById(blocks, String(event.active.id));
      if (!block) return;

      await handleDragDrop(block, dropData, mutations);
    },
    [blocks, mutations, setActiveBlock, setActiveGesture]
  );

  return {
    handleDragStart,
    handleDragEnd,
    handleDragCancel,
    sensors,
  };
}
