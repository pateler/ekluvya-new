import React, { useState } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';
import { BRAND } from '@/shared/constants';

export const SupportBotWidget: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'bot'; text: string }>>([
    // MIGRATION-NOTE: no free-trial claim (the old site has none; brand rule); endpoint moved off the dropped /api/v1.
    { role: 'bot', text: 'Hi! Ask me about Ekluvya plans, the offline app, or refunds.' },
  ]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    const msg = input.trim();
    setMessages((m) => [...m, { role: 'user', text: msg }]);
    setInput('');
    try {
      const res = await fetch('/api/ai/support/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg }),
      });
      const data = await res.json();
      setMessages((m) => [...m, { role: 'bot', text: data.reply || 'Reach us on WhatsApp!' }]);
    } catch {
      setMessages((m) => [...m, { role: 'bot', text: `Contact ${BRAND.supportPhone} on WhatsApp.` }]);
    }
  };

  return (
    <div className="fixed bottom-20 right-4 z-40 md:bottom-5">
      {open ? (
        <div className="w-80 overflow-hidden rounded-card border border-borderc bg-surface shadow-elevated">
          <div className="flex items-center justify-between bg-brand-gradient px-4 py-3 text-on-accent">
            <span className="text-xs font-bold">Ekluvya Help &amp; Pricing Bot</span>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close support chat">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="max-h-60 space-y-2 overflow-y-auto p-3 text-xs">
            {messages.map((m, i) => (
              <div
                key={i}
                className={`rounded-xl px-3 py-2 ${
                  m.role === 'user' ? 'ml-8 bg-primary text-on-accent' : 'mr-6 bg-surface-bg text-ink'
                }`}
              >
                {m.text}
              </div>
            ))}
          </div>
          <form onSubmit={send} className="flex gap-1.5 border-t border-borderc p-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about pricing or refunds..."
              className="flex-1 rounded-lg border border-borderc px-2.5 py-1.5 text-xs"
            />
            <button
              type="submit"
              aria-label="Send message"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-on-accent"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
          <a
            href={BRAND.whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="block border-t border-borderc bg-success-soft py-1.5 text-center text-[11px] font-bold text-success hover:underline"
          >
            Chat with Human Support on WhatsApp →
          </a>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Ekluvya Support Assistant"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-gradient text-on-accent shadow-elevated transition-transform hover:scale-105"
        >
          <MessageCircle className="h-5 w-5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};
