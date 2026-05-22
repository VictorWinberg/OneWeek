import { useCalendarStore } from '@/stores/calendarStore';

/**
 * Calendar is locked by default (or via lock button). A press-and-hold session
 * temporarily unlocks via `isPressUnlockActive` without persisting to storage.
 */
export function useEffectiveCalendarLock() {
  const isCalendarLocked = useCalendarStore((s) => s.isCalendarLocked);
  const isPressUnlockActive = useCalendarStore((s) => s.isPressUnlockActive);

  return {
    isCalendarLocked,
    isPressUnlockActive,
    isEffectivelyLocked: isCalendarLocked && !isPressUnlockActive,
  };
}

export function getIsEffectivelyLocked(): boolean {
  const { isCalendarLocked, isPressUnlockActive } = useCalendarStore.getState();
  return isCalendarLocked && !isPressUnlockActive;
}
