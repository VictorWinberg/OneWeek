import { useCalendarStore } from '@/stores/calendarStore';
import { useEffectiveCalendarLock } from '@/hooks/useEffectiveCalendarLock';
import { useAppContext } from '@/contexts/AppContext';
import LockIcon from '@/assets/icons/lock.svg?react';
import UnlockIcon from '@/assets/icons/unlock.svg?react';

interface CalendarLockButtonProps {
  size?: 'sm' | 'md';
  className?: string;
}

export function CalendarLockButton({ size = 'md', className = '' }: CalendarLockButtonProps) {
  const { isCalendarLocked, toggleCalendarLocked, setPressUnlockActive } = useCalendarStore();
  const { isEffectivelyLocked } = useEffectiveCalendarLock();
  const { setActiveBlock, setHolding } = useAppContext();

  const handleToggle = () => {
    const willLock = !isCalendarLocked;
    toggleCalendarLocked();
    setPressUnlockActive(false);
    if (willLock) {
      setActiveBlock(null);
      setHolding(null);
    }
  };
  const iconClass = size === 'sm' ? 'w-4 h-4' : 'w-5 h-5';
  const paddingClass = size === 'sm' ? 'p-1.5' : 'p-2';

  return (
    <button
      type="button"
      onClick={handleToggle}
      className={`${paddingClass} rounded-lg transition-colors ${
        isEffectivelyLocked
          ? 'bg-[var(--color-accent)]/20 hover:bg-[var(--color-accent)]/30 text-[var(--color-accent)]'
          : 'hover:bg-[var(--color-bg-tertiary)] text-[var(--color-text-primary)]'
      } ${className}`}
      aria-label={
        isEffectivelyLocked
          ? 'Lås upp kalender (aktivera drag and drop)'
          : 'Lås kalender (inaktivera drag and drop)'
      }
      aria-pressed={isEffectivelyLocked}
      title={
        isEffectivelyLocked ? 'Låst – dra och släpp avstängt' : 'Upplåst – dra och släpp aktiverat'
      }
    >
      {isEffectivelyLocked ? (
        <LockIcon className={iconClass} aria-hidden="true" />
      ) : (
        <UnlockIcon className={iconClass} aria-hidden="true" />
      )}
    </button>
  );
}
