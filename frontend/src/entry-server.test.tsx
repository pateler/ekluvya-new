import { describe, expect, it } from 'vitest';
import { render, splitHoisted } from './entry-server';

describe('SSR render', () => {
  it('moves page metadata to <head> and keeps it out of the app markup', () => {
    const r = render('/', {}, {});
    expect(r.headTags).toMatch(/<title>Ekluvya — Empowering Every Student to Learn &(amp;)? Succeed<\/title>/); // React 19 may hoist preload links first
    expect(r.headTags).toContain('<link rel="canonical" href="https://ekluvya.guru/"/>');
    expect(r.html).toMatch(/"@type":"EducationalOrganization"[^<]*"logo":"https:\/\/ekluvya.guru\/brand\/icon-512.png"/);
    expect(r.html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(r.html).not.toContain('<title>');
    expect(r.html.length).toBeGreaterThan(5000);
    expect(r.isNotFound).toBe(false);
  });

  it('reads theme and language from the cookie and flags unknown routes', () => {
    const r = render('/no-such-page', {}, { cookie: 'ek_lang=hi; ek-theme=dark' });
    expect(r.htmlAttributes).toEqual({ lang: 'hi', 'data-theme': 'dark', class: 'dark' });
    expect(r.isNotFound).toBe(true);
    expect(render('/', {}, {}).htmlAttributes).toEqual({ lang: 'en' });
  });

  it('splitHoisted stops at the first non-metadata node', () => {
    expect(splitHoisted('<title>a</title><meta name="x"/><div><title>svg</title></div>')).toEqual({
      head: '<title>a</title><meta name="x"/>',
      body: '<div><title>svg</title></div>',
    });
  });
});
