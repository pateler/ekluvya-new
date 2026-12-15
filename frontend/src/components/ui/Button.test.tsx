import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Button } from './Button';

describe('Design System UI primitives', () => {
  it('renders Button with the accent token (no hard-coded colours)', () => {
    const html = renderToStaticMarkup(<Button>Explore courses</Button>);
    expect(html).toContain('Explore courses');
    expect(html).toContain('bg-accent');
    expect(html).toContain('text-on-accent');
    expect(html).not.toMatch(/#[0-9A-Fa-f]{6}/);
  });
});
