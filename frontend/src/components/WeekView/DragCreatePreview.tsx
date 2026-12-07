import type { DragCreatePreview as Preview } from '@/hooks/useHourViewDragCreate';

interface DragCreatePreviewProps {
  preview: Preview;
  /** Narrow columns: stack start and end time */
  compact?: boolean;
}

/** Outline of the event being drawn in the hour grid, labelled with its time range */
export function DragCreatePreview({ preview, compact = false }: DragCreatePreviewProps) {
  return (
    <div
      data-drag-create-preview
      className="absolute left-0 right-0 border-2 border-[var(--color-accent)] bg-[var(--color-bg-secondary)] rounded pointer-events-none z-20 overflow-hidden before:absolute before:inset-0 before:bg-[var(--color-accent)]/10 before:rounded"
      style={preview.style}
    >
      <span
        className={`relative block font-semibold text-[var(--color-accent)] leading-none ${
          compact ? 'text-[8px] px-0.5 pt-px' : 'text-xs px-1.5 pt-1'
        }`}
      >
        {compact ? (
          <>
            {preview.startTime}
            <br />
            {preview.endTime}
          </>
        ) : (
          `${preview.startTime} – ${preview.endTime}`
        )}
      </span>
    </div>
  );
}
