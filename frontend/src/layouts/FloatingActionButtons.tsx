import React from 'react';
import { Link } from 'react-router';
import { HelpCircle, MessageCircle } from 'lucide-react';
import { CONTACT } from '@/pages/home/homeContent';

const WHATSAPP_TEXT =
  'Hello Ekluvya Team,\n\n' +
  "I hope this message finds you well. I'm interested in learning more about your courses and services. Could you please share details about the features, offerings, and any other relevant information?\n\n" +
  'I look forward to your response. Thank you.';

const FAB =
  'flex h-12 w-12 items-center justify-center rounded-pill border border-line bg-surface text-ink shadow-2 transition-colors duration-fast hover:border-accent hover:text-accent';

/** Old FloatingActionButtons: WhatsApp + FAQ on every public page (stacked above the support bot). */
export const FloatingActionButtons: React.FC = () => (
  <div className="fixed bottom-36 right-4 z-40 flex flex-col gap-2 md:bottom-24">
    <a
      href={`https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent(WHATSAPP_TEXT)}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Contact us on WhatsApp"
      title="WhatsApp"
      className={FAB}
    >
      <MessageCircle className="h-5 w-5" aria-hidden="true" />
    </a>
    <Link to="/faq" aria-label="Frequently asked questions" title="FAQ" className={FAB}>
      <HelpCircle className="h-5 w-5" aria-hidden="true" />
    </Link>
  </div>
);
