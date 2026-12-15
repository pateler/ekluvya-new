import React from 'react';
import { Play } from 'lucide-react';

export interface ChatBubbleProps {
  role: 'user' | 'assistant';
  content: string;
  citations?: Array<{ label: string; timestampSec?: number; href?: string }>;
  onJumpTimestamp?: (sec: number) => void;
}

export const ChatBubble: React.FC<ChatBubbleProps> = ({
  role,
  content,
  citations,
  onJumpTimestamp,
}) => {
  const isUser = role === 'user';
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
          isUser
            ? 'bg-primary text-on-accent'
            : 'border border-borderc bg-surface text-ink shadow-xs'
        }`}
      >
        <p className="whitespace-pre-line">{content}</p>
        {!isUser && citations && citations.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-borderc pt-2">
            {citations.map((c, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => typeof c.timestampSec === 'number' && onJumpTimestamp?.(c.timestampSec)}
                className="inline-flex items-center gap-1 rounded-pill bg-primary-tint px-2.5 py-0.5 text-xs font-semibold text-primary hover:bg-primary hover:text-on-accent"
              >
                <Play className="h-3 w-3" aria-hidden="true" />
                {c.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
