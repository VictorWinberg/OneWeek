import { useDraggable } from '@dnd-kit/core';
import type { Block } from '@/types';
import { getInitial } from '@/types';
import { useConfigStore } from '@/stores/configStore';
import { useEffectiveCalendarLock } from '@/hooks/useEffectiveCalendarLock';
import { formatBlockTime, isBlockPast, isBlockCurrent } from '@/services/calendarNormalizer';
import { useAppContext } from '@/contexts/AppContext';
import { usePressAndHold } from '@/hooks/usePressAndHold';

interface EventCardProps {
  block: Block;
  compact?: boolean;
  fillHeight?: boolean;
  draggable?: boolean;
  isAllDay?: boolean;
  hideTime?: boolean;
  extraCompact?: boolean;
  truncate?: boolean;
}

export function EventCard({
  block,
  compact = false,
  fillHeight = false,
  draggable = false,
  isAllDay = false,
  hideTime = false,
  extraCompact = false,
  truncate = false,
}: EventCardProps) {
  // Get callbacks from context
  const { onBlockClick, setHolding } = useAppContext();
  const { isEffectivelyLocked } = useEffectiveCalendarLock();
  const { getPersonById } = useConfigStore();
  const person = getPersonById(block.calendarId);
  const isDraggable = draggable && !!person;
  const canDrag = isDraggable && !isEffectivelyLocked;
  const isPast = isBlockPast(block);
  const isCurrent = isBlockCurrent(block);

  const blockId = `${block.calendarId}-${block.id}`;

  // Setup draggable
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: blockId,
    // Keep registered while locked so pointerdown is tracked; drag start is gated in useDragAndDrop
    disabled: !isDraggable,
  });

  // Setup press-and-hold touch interaction (persistently unlocked mobile only)
  const { elementRef: pressAndHoldElementRef, isHolding } = usePressAndHold({
    blockId,
    enabled: canDrag,
    onHoldStart: setHolding,
    onHoldEnd: () => setHolding(null),
    isDragging,
  });

  // Combined ref callback
  const combinedRef = (element: HTMLElement | null) => {
    pressAndHoldElementRef(element);
    setNodeRef(element);
  };

  const style = {
    // Don't apply transform - DragOverlay handles the dragged element position
    opacity: isDragging ? 0.3 : 1,
    backgroundColor: person ? `color-mix(in srgb, ${person.color} 25%, var(--color-bg-secondary))` : 'transparent',
    borderLeft: person ? `4px solid ${person.color}` : 'none',
    touchAction: isDraggable ? 'none' : 'pan-y',
    transform: isHolding && !isDragging ? 'scale(1.05)' : undefined,
    transition: isHolding && !isDragging ? 'transform 0.1s ease-out' : undefined,
  } as React.CSSProperties;

  if (!person) {
    return null; // Don't render if person/calendar not found
  }

  const initial = getInitial(person.name);

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation(); // Prevent triggering parent click handlers
    onBlockClick(block);
  };


  return (
    <button
      ref={combinedRef}
      data-event-card
      data-block-id={blockId}
      style={style}
      onClick={handleClick}
      {...(isDraggable ? { ...listeners, ...attributes } : {})}
      className={`
        group relative w-full text-left rounded-lg transition-all duration-200
        flex flex-col items-start justify-start select-none
        ${fillHeight ? 'h-full' : ''}
        ${extraCompact || (compact && isAllDay) ? 'p-0.5 py-0.5' : compact ? 'p-1.5' : 'p-3'}
        ${isPast ? 'opacity-60' : ''}
        ${isCurrent ? 'ring-2 ring-white/30 shadow-lg' : ''}
        ${canDrag ? 'cursor-grab active:cursor-grabbing' : ''}
        ${!isDragging ? 'hover:scale-[1.02] hover:shadow-lg' : ''}
        focus:outline-none focus:ring-2 focus:ring-white/50
      `}
    >
      {/* Avatar */}
      <div
        className={`
          absolute -top-1 -right-1 rounded-full flex items-center justify-center
          font-bold shadow-md
          ${compact && isAllDay ? 'w-3 h-3 text-[6px]' : compact ? 'w-4 h-4 text-[8px]' : 'w-6 h-6 text-xs'}
        `}
        style={{
          backgroundColor: person.color,
          color: 'var(--color-bg-primary)',
          WebkitTouchCallout: 'none',
          WebkitUserSelect: 'none',
        }}
      >
        {initial.charAt(0)}
      </div>

      {/* Content */}
      <div className="pr-3 overflow-hidden w-full">
        <h4
          className={`
            font-medium text-[var(--color-text-primary)]
            ${
              truncate
                ? 'text-[8px] leading-tight whitespace-nowrap overflow-hidden text-ellipsis'
                : compact && isAllDay
                ? 'text-[8px] leading-tight wrap-anywhere'
                : compact
                ? 'text-[11px] leading-tight wrap-anywhere'
                : 'text-sm wrap-anywhere'
            }
          `}
          style={{
            WebkitTouchCallout: 'none',
            WebkitUserSelect: 'none',
          }}
        >
          {block.title}
        </h4>

        {!isAllDay && !hideTime && (
          <p
            className={`mt-0.5 text-[var(--color-text-secondary)] ${compact ? 'text-[9px] leading-tight' : 'text-xs'}`}
            style={{
              WebkitTouchCallout: 'none',
              WebkitUserSelect: 'none',
            }}
          >
            {formatBlockTime(block)}
          </p>
        )}
      </div>

      {/* Current indicator */}
      {isCurrent && (
        <div className="absolute left-0 top-0 bottom-0 w-1 bg-[var(--color-accent)] rounded-l-lg animate-pulse" />
      )}
    </button>
  );
}
