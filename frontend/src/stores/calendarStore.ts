import { create } from 'zustand';
import type { Block } from '@/types';

const CALENDAR_LOCK_STORAGE_KEY = 'calendarLocked';

function readCalendarLockedFromStorage(): boolean {
  try {
    const item = window.localStorage.getItem(CALENDAR_LOCK_STORAGE_KEY);
    return item ? JSON.parse(item) : true;
  } catch {
    return true;
  }
}

function persistCalendarLocked(locked: boolean): void {
  try {
    window.localStorage.setItem(CALENDAR_LOCK_STORAGE_KEY, JSON.stringify(locked));
  } catch {
    // ignore storage errors
  }
}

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
  isCalendarLocked: boolean;
  /** Temporary unlock for the current press-and-hold gesture (not persisted) */
  isPressUnlockActive: boolean;
  /** Set when press-unlock ends so dragEnd can still apply the drop after pointerup */
  pressUnlockDropPending: boolean;
  /** Block id under pointer when press-unlock fired (sync read for drag start) */
  pressUnlockBlockId: string | null;
  /** True while drag-to-create selection is active in hour view */
  isHourViewDragCreating: boolean;

  // Actions
  setSelectedDate: (date: Date) => void;
  selectBlock: (block: Block | null) => void;
  setCalendarLocked: (locked: boolean) => void;
  toggleCalendarLocked: () => void;
  setPressUnlockActive: (active: boolean) => void;
  setHourViewDragCreating: (creating: boolean) => void;
}

export const useCalendarStore = create<CalendarState>((set) => ({
  // Initial state
  selectedDate: new Date(),
  selectedBlock: null,
  isCalendarLocked: readCalendarLockedFromStorage(),
  isPressUnlockActive: false,
  pressUnlockDropPending: false,
  pressUnlockBlockId: null,
  isHourViewDragCreating: false,

  // Actions
  setSelectedDate: (date) => {
    set({ selectedDate: date });
  },

  selectBlock: (block) => {
    set({ selectedBlock: block });
  },

  setCalendarLocked: (locked) => {
    persistCalendarLocked(locked);
    set({ isCalendarLocked: locked });
  },

  toggleCalendarLocked: () => {
    set((state) => {
      const locked = !state.isCalendarLocked;
      persistCalendarLocked(locked);
      return {
        isCalendarLocked: locked,
        isPressUnlockActive: false,
        pressUnlockDropPending: false,
        pressUnlockBlockId: null,
        isHourViewDragCreating: false,
      };
    });
  },

  setPressUnlockActive: (active) => {
    if (active) {
      set({ isPressUnlockActive: true, pressUnlockDropPending: true });
    } else {
      set({ isPressUnlockActive: false });
    }
  },

  setHourViewDragCreating: (creating) => {
    set({ isHourViewDragCreating: creating });
  },
}));
