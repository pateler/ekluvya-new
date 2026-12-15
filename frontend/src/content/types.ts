/**
 * MIGRATION-NOTE (audit phase 5): content of the old About, legal, FAQ and blog pages, taken VERBATIM from the old
 * view files (_archive/ekluvya/ekluvya/frontend/src/pages). Text keeps its inline markup as a small HTML subset
 * (strong, em, a, code, br), drawn by <Prose> without innerHTML.
 */
export type Block =
  | { t: 'h2' | 'h3' | 'h4'; html: string; id: string }
  | { t: 'p' | 'quote' | 'h5' | 'h6' | 'figcaption' | 'label' | 'summary' | 'dt' | 'dd'; html: string }
  | { t: 'ul' | 'ol'; items: string[] }
  | { t: 'dl'; items: [string, string][] }
  | { t: 'chips'; items: string[] }
  | { t: 'table'; head: boolean; rows: string[][] };

export interface ContentDoc {
  slug: string;
  /** The old URL, served as a real page. */
  path: string;
  /** The old view file it came from. */
  source: string;
  title: string;
  titleHtml: string;
  eyebrow: string | null;
  intro: string | null;
  updated: string | null;
  /** The old routeMeta.ts title and description. */
  seo: { title: string | null; description: string | null };
  blocks: Block[];
}

export interface BlogPostDoc {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  author: string;
  authorRole: string;
  authorInitials: string;
  date: string;
  readTime: string;
  category: string;
  featured: boolean;
  image: string;
  blocks: Block[];
}
