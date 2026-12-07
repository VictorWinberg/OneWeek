import {
  memo,
  useRef,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useCallback,
  startTransition,
  type ReactNode,
} from 'react';
import { addWeeks, subWeeks } from 'date-fns';
import { useSwipeNavigation, SWIPE_ANIMATION_MS } from '@/hooks/useSwipeNavigation';
import { useWeekEvents } from '@/hooks/useCalendarQueries';
import { getWeekDays } from '@/utils/dateUtils';
import type { Block } from '@/types';

interface WeekData {
  date: Date;
  weekDays: Date[];
  blocks: Block[];
  isLoading: boolean;
}

interface SwipeableWeekContainerProps {
  selectedDate: Date;
  onPrevWeek?: () => void;
  onNextWeek?: () => void;
  isDisabled?: boolean;
  children: (weekData: WeekData) => ReactNode;
}

const NO_BLOCKS: Block[] = [];

interface WeekPaneProps {
  /** Any date in the week, as a timestamp so the pane only re-renders when the week changes */
  dateTime: number;
  blocks: Block[];
  isLoading: boolean;
  width: number;
  render: (weekData: WeekData) => ReactNode;
}

/**
 * One week of the strip. Memoized so that dragging the strip (which updates the
 * container on every touch move) does not re-render three full week views.
 */
const WeekPane = memo(function WeekPane({ dateTime, blocks, isLoading, width, render }: WeekPaneProps) {
  const weekData = useMemo<WeekData>(() => {
    const date = new Date(dateTime);
    return { date, weekDays: getWeekDays(date), blocks, isLoading };
  }, [dateTime, blocks, isLoading]);

  return (
    <div className="h-full overflow-hidden flex flex-col" style={{ width: `${width}px`, flexShrink: 0 }}>
      {render(weekData)}
    </div>
  );
});

export function SwipeableWeekContainer({
  selectedDate,
  onPrevWeek,
  onNextWeek,
  isDisabled = false,
  children,
}: SwipeableWeekContainerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(0);

  const prevWeekDate = subWeeks(selectedDate, 1);
  const nextWeekDate = addWeeks(selectedDate, 1);

  const { data: currentBlocks = NO_BLOCKS, isLoading: isCurrentLoading } = useWeekEvents(selectedDate);
  const { data: prevBlocks = NO_BLOCKS, isLoading: isPrevLoading } = useWeekEvents(prevWeekDate);
  const { data: nextBlocks = NO_BLOCKS, isLoading: isNextLoading } = useWeekEvents(nextWeekDate);

  useEffect(() => {
    const updateWidth = () => {
      if (containerRef.current) {
        const width = containerRef.current.offsetWidth;
        if (width > 0) {
          setContainerWidth(width);
        }
      }
    };

    updateWidth();

    if (containerRef.current) {
      const resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const width = entry.contentRect.width;
          if (width > 0) {
            setContainerWidth(width);
          }
        }
      });

      resizeObserver.observe(containerRef.current);
      window.addEventListener('resize', updateWidth);

      return () => {
        resizeObserver.disconnect();
        window.removeEventListener('resize', updateWidth);
      };
    }
  }, []);

  const {
    offsetX,
    isDragging,
    isAnimating,
    resetSwipeState,
    containerRef: swipeContainerRef,
  } = useSwipeNavigation({
    onPrevWeek,
    onNextWeek,
    isDisabled,
    containerWidth,
  });

  const combinedRef = useCallback(
    (element: HTMLDivElement | null) => {
      containerRef.current = element;
      swipeContainerRef(element);
    },
    [swipeContainerRef]
  );

  // When a swipe starts, line the neighbouring weeks up with the current week's
  // scroll position so the strip slides as one sheet.
  const stripRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!isDragging || !stripRef.current) return;
    const [prevPane, currentPane, nextPane] = Array.from(stripRef.current.children);
    if (!currentPane) return;
    currentPane.querySelectorAll('[data-week-scroll]').forEach((scroller, index) => {
      for (const pane of [prevPane, nextPane]) {
        const sibling = pane?.querySelectorAll('[data-week-scroll]')[index];
        if (sibling) sibling.scrollTop = scroller.scrollTop;
      }
    });
  }, [isDragging]);

  const [prevSelectedDate, setPrevSelectedDate] = useState(selectedDate);
  const dateChanged = prevSelectedDate.getTime() !== selectedDate.getTime();

  useLayoutEffect(() => {
    if (dateChanged) {
      resetSwipeState();
    }
  }, [selectedDate, resetSwipeState, dateChanged]);

  useEffect(() => {
    if (dateChanged) {
      startTransition(() => {
        setPrevSelectedDate(selectedDate);
      });
    }
  }, [selectedDate, dateChanged]);

  const baseOffset = -containerWidth;
  const effectiveOffsetX = dateChanged && !isDragging && !isAnimating ? 0 : offsetX;
  const transformX = baseOffset + effectiveOffsetX;

  return (
    <div
      ref={combinedRef}
      className="h-full overflow-hidden relative"
      style={{
        // Only allow vertical panning - horizontal should be handled by dnd-kit for dragging
        // or by swipe navigation for week navigation
        touchAction: isDragging ? 'none' : 'pan-y',
        userSelect: isDragging ? 'none' : 'auto',
        WebkitUserSelect: isDragging ? 'none' : 'auto',
      }}
    >
      <div
        ref={stripRef}
        className="flex h-full"
        style={{
          width: `${containerWidth * 3}px`,
          transform: `translateX(${transformX}px)`,
          transition: isAnimating ? `transform ${SWIPE_ANIMATION_MS}ms cubic-bezier(0.2, 0, 0, 1)` : 'none',
          willChange: isDragging || isAnimating ? 'transform' : 'auto',
        }}
      >
        <WeekPane
          dateTime={prevWeekDate.getTime()}
          blocks={prevBlocks}
          isLoading={isPrevLoading}
          width={containerWidth}
          render={children}
        />
        <WeekPane
          dateTime={selectedDate.getTime()}
          blocks={currentBlocks}
          isLoading={isCurrentLoading}
          width={containerWidth}
          render={children}
        />
        <WeekPane
          dateTime={nextWeekDate.getTime()}
          blocks={nextBlocks}
          isLoading={isNextLoading}
          width={containerWidth}
          render={children}
        />
      </div>
    </div>
  );
}
