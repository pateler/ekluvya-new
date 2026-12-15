import React from 'react';
import { useAppStore } from '@/stores/useAppStore';

const CLASS_OPTIONS = [
  { slug: 'nursery-kg', label: 'Nursery–KG' },
  { slug: 'class-1-5', label: 'Class 1–5' },
  { slug: 'class-6', label: 'Class 6' },
  { slug: 'class-7', label: 'Class 7' },
  { slug: 'class-8', label: 'Class 8' },
  { slug: 'class-9', label: 'Class 9' },
  { slug: 'class-10', label: 'Class 10' },
  { slug: 'class-11', label: 'Class 11' },
  { slug: 'class-12', label: 'Class 12' },
];

const BOARD_OPTIONS = [
  { code: 'cbse', label: 'CBSE' },
  { code: 'icse', label: 'ICSE' },
  { code: 'state', label: 'State Board' },
  { code: 'jee', label: 'IIT-JEE' },
  { code: 'neet', label: 'NEET' },
];

export interface ClassBoardSelectorProps {
  onSelect?: (selectedClass: string, selectedBoard: string) => void;
  compact?: boolean;
}

export const ClassBoardSelector: React.FC<ClassBoardSelectorProps> = ({
  onSelect,
  compact = false,
}) => {
  const { selectedClass, selectedBoard, setSelector } = useAppStore();

  const handleClass = (slug: string) => {
    setSelector({ selectedClass: slug });
    onSelect?.(slug, selectedBoard);
  };

  const handleBoard = (code: string) => {
    setSelector({ selectedBoard: code });
    onSelect?.(selectedClass, code);
  };

  return (
    <div
      className={`rounded-card border border-borderc bg-surface shadow-card ${compact ? 'p-3' : 'p-4 sm:p-5'}`}
    >
      <div className="space-y-3">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-ink-muted">
            1. Select Class
          </p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Select class">
            {CLASS_OPTIONS.map((opt) => {
              const active = selectedClass === opt.slug;
              return (
                <button
                  key={opt.slug}
                  type="button"
                  onClick={() => handleClass(opt.slug)}
                  aria-pressed={active}
                  className={`min-h-[36px] rounded-pill px-3 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-primary text-on-accent shadow-xs'
                      : 'bg-surface-muted text-ink hover:bg-primary-tint hover:text-primary'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-ink-muted">
            2. Select Board or Target Exam
          </p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Select board or exam">
            {BOARD_OPTIONS.map((opt) => {
              const active = selectedBoard === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => handleBoard(opt.code)}
                  aria-pressed={active}
                  className={`min-h-[36px] rounded-pill px-3.5 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-accent text-on-accent shadow-xs'
                      : 'bg-surface-muted text-ink hover:bg-accent-tint hover:text-accent'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
