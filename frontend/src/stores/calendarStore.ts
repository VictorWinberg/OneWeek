import { create } from 'zustand';
import type { Block } from '@/types';

/** Drag gesture currently in progress in the week view */
export type CalendarGesture = 'none' | 'move' | 'create';

/**
 * Calendar Store - UI State Only
 *
 * This store handles UI-related state like selected date and selected block.
 * All data fetching, caching, and mutations are handled by React Query hooks.
 */

interface CalendarState {
  // UI State
  selectedDate: Date;
  selectedBlock: Block | null;
  /** Set synchronously when a drag starts so swipe/scroll handlers can stand down */
  activeGesture: CalendarGesture;

  // Actions
  setSelectedDate: (date: Date) => void;
  selectBlock: (block: Block | null) => void;
  setActiveGesture: (gesture: CalendarGesture) => void;
}

export const useCalendarStore = create<CalendarState>((set) => ({
  // Initial state
  selectedDate: new Date(),
  selectedBlock: null,
  activeGesture: 'none',

  // Actions
  setSelectedDate: (date) => {
    set({ selectedDate: date });
  },

  selectBlock: (block) => {
    set({ selectedBlock: block });
  },

  setActiveGesture: (gesture) => {
    set({ activeGesture: gesture });
  },
}));
