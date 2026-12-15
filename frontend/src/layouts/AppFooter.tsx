import React from 'react';
import { Link } from 'react-router';
import { Mail, Phone } from 'lucide-react';
import { Logo } from '@/components/brand/Logo';
import { CONTACT, FOOTER_POLICIES, FOOTER_QUICK, SOCIAL } from '@/pages/home/homeContent';

const HEADING = 'text-xs font-semibold uppercase tracking-[0.12em] text-muted';
const LINK = 'inline-flex min-h-[36px] items-center text-sm text-ink hover:text-accent';

const Column: React.FC<{ title: string; links: { label: string; href: string }[] }> = ({
  title,
  links,
}) => (
  <nav aria-label={title}>
    <h2 className={HEADING}>{title}</h2>
    <ul className="mt-3 space-y-1">
      {links.map((l) => (
        <li key={l.href}>
          <Link to={l.href} className={LINK}>
            {l.label}
          </Link>
        </li>
      ))}
    </ul>
  </nav>
);

const KEY_LINKS = [
  { label: 'About us', href: '/about-us' },
  { label: 'Courses', href: '/home/courses' },
  { label: 'Contact us', href: '/contact-us' },
  { label: 'Privacy Policy', href: '/privacy-policy' },
  { label: 'Terms of Service', href: '/terms-of-service' },
];

/** One row for app-style screens. */
const CompactFooter = () => (
  <footer className="border-t border-line bg-surface">
    <div className="flex flex-col items-start gap-3 px-4 py-4 text-xs text-muted lg:flex-row lg:items-center lg:px-6">
      <Logo variant="horizontal" height={24} linked />
      <ul className="flex flex-wrap gap-x-4">
        {KEY_LINKS.map((l) => (
          <li key={l.href}>
            <Link to={l.href} className="inline-flex min-h-[36px] items-center hover:text-accent">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
      <p className="lg:ml-auto">
        © {new Date().getFullYear()} <span className="font-semibold text-ink">{CONTACT.company}</span>. All Rights Reserved.
      </p>
    </div>
  </footer>
);

/** Old site footer: logo + about line · Quick Links · Policy Links · Our Newsletter (app badges, call us) · socials · ©. */
const FullFooter = () => (
  <footer className="border-t border-line bg-surface pb-10 pt-12">
    <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-4 sm:grid-cols-2 sm:px-6 xl:grid-cols-4">
      <div>
        <Logo variant="horizontal" height={40} linked />
        <p className="mt-4 max-w-sm text-sm text-muted">
          Ekluvya is India&apos;s first educational OTT platform where your child has the power to
          choose from the country&apos;s best teachers for any topic.
        </p>
        <ul className="mt-4 flex flex-wrap gap-2" aria-label="Ekluvya on social media">
          {SOCIAL.map((s) => (
            <li key={s.label}>
              <a
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-tap items-center rounded-pill border border-line px-3 text-xs font-semibold text-ink hover:border-accent hover:text-accent"
              >
                {s.label}
              </a>
            </li>
          ))}
        </ul>
      </div>
      <Column title="Quick Links" links={FOOTER_QUICK} />
      <Column title="Policy Links" links={FOOTER_POLICIES} />
      <div>
        <h2 className={HEADING}>Our Newsletter</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <a
            href={CONTACT.playStore}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-tap flex-col justify-center rounded-xl bg-ink px-4 text-canvas hover:opacity-90"
          >
            <span className="text-[10px] leading-none">Get it on</span>
            <span className="text-sm font-semibold leading-tight">Google Play</span>
          </a>
          <a
            href={CONTACT.appStore}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-tap flex-col justify-center rounded-xl bg-ink px-4 text-canvas hover:opacity-90"
          >
            <span className="text-[10px] leading-none">Download on the</span>
            <span className="text-sm font-semibold leading-tight">App Store</span>
          </a>
        </div>
        <p className={`${HEADING} mt-6`}>Got Questions? Call us</p>
        <div className="mt-2 space-y-1 text-sm text-ink">
          <a
            href={`tel:${CONTACT.phone.replace(/\s+/g, '')}`}
            className="flex min-h-[36px] items-center gap-2 hover:text-accent"
          >
            <Phone className="h-4 w-4 text-muted" aria-hidden="true" /> {CONTACT.phone}
          </a>
          <a
            href={`mailto:${CONTACT.email}`}
            className="flex min-h-[36px] items-center gap-2 hover:text-accent"
          >
            <Mail className="h-4 w-4 text-muted" aria-hidden="true" /> {CONTACT.email}
          </a>
        </div>
      </div>
    </div>

    <div className="mx-auto mt-10 flex max-w-7xl flex-col items-start justify-between gap-3 border-t border-line px-4 pt-6 text-xs text-muted sm:flex-row sm:items-center sm:pl-6 sm:pr-24">
      <p>
        © {new Date().getFullYear()}{' '}
        <span className="font-semibold text-ink">{CONTACT.company}</span>. All Rights Reserved.
      </p>
      <Link to="/contact-us" className="inline-flex min-h-[36px] items-center hover:text-accent">
        Contact us
      </Link>
    </div>
  </footer>
);

export const AppFooter: React.FC<{ compact?: boolean }> = ({ compact }) => (compact ? <CompactFooter /> : <FullFooter />);
