import React, { useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useParams } from 'react-router';
import type { SsrPayload } from '@/types/ssr';
import { Badge } from '@/components/ui';

export const BlogPage: React.FC<{ initialData?: Partial<SsrPayload> }> = ({ initialData }) => {
  const { slug } = useParams();
  const [tagFilter, setTagFilter] = useState('All');
  const posts = initialData?.blogs ?? [];

  if (slug) {
    const post = posts.find((p) => p.slug === slug) ?? posts[0];
    if (!post) return null;
    const articleSchema = {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: post.title,
      description: post.excerpt,
      author: { '@type': 'Organization', name: 'Ekluvya' },
    };
    return (
      <>
        <Helmet>
          <title>{post.title} — Ekluvya Blog</title>
          <meta name="description" content={post.excerpt} />
          <link rel="canonical" href={`https://ekluvya.guru/blog/${post.slug}`} />
          <script type="application/ld+json">{JSON.stringify(articleSchema)}</script>
        </Helmet>
        <article className="mx-auto max-w-3xl space-y-5 px-4 py-12 sm:px-6">
          <Link to="/blog" className="text-xs font-bold text-primary hover:underline">
            ← Back to Blog
          </Link>
          <div className="flex flex-wrap gap-1.5">
            {post.tags.map((t) => (
              <Badge key={t} tone="primary">{t}</Badge>
            ))}
          </div>
          <h1 className="type-display text-ink">{post.title}</h1>
          <p className="text-base leading-relaxed text-ink-muted">{post.excerpt}</p>
          <div className="space-y-4 border-t border-borderc pt-5 text-sm leading-7 text-ink sm:text-base">
            {post.contentMd.split('\n\n').map((para, idx) => (
              <p key={idx}>{para}</p>
            ))}
          </div>
        </article>
      </>
    );
  }

  const allTags = ['All', ...Array.from(new Set(posts.flatMap((p) => p.tags)))];
  const visible = tagFilter === 'All' ? posts : posts.filter((p) => p.tags.includes(tagFilter));

  return (
    <>
      <Helmet>
        <title>Ekluvya Blog — Study Tips, Board Updates &amp; Parenting Guides</title>
        <meta
          name="description"
          content="Evidence-backed study strategies, NEP updates, flashcard techniques, and parenting guides for Indian K-12, JEE & NEET students."
        />
        <link rel="canonical" href="https://ekluvya.guru/blog" />
      </Helmet>

      <div className="mx-auto max-w-7xl space-y-8 px-4 py-12 sm:px-6">
        <div>
          <Badge tone="primary">News &amp; Study Guides</Badge>
          <h1 className="type-display mt-2 text-ink">Learning Never Stops</h1>
          <div className="mt-5 flex flex-wrap gap-2">
            {allTags.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTagFilter(t)}
                className={`min-h-[36px] rounded-pill px-3.5 py-1 text-xs font-bold ${
                  tagFilter === t
                    ? 'bg-primary text-on-accent'
                    : 'border border-borderc bg-surface text-ink-muted'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {visible.map((p) => (
            <article
              key={p.slug}
              className="flex flex-col justify-between rounded-card border border-borderc bg-surface p-6 shadow-card"
            >
              <div>
                <div className="flex flex-wrap gap-1.5">
                  {p.tags.map((t) => (
                    <Badge key={t} tone="neutral">{t}</Badge>
                  ))}
                </div>
                <h2 className="mt-3 text-lg font-bold text-ink">
                  <Link to={`/blog/${p.slug}`} className="hover:text-primary">
                    {p.title}
                  </Link>
                </h2>
                <p className="mt-2 text-sm text-ink-muted">{p.excerpt}</p>
              </div>
              <Link
                to={`/blog/${p.slug}`}
                className="mt-4 inline-block text-xs font-bold text-primary hover:underline"
              >
                Read article →
              </Link>
            </article>
          ))}
        </div>
      </div>
    </>
  );
};
