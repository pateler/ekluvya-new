import { SitemapStream, streamToPromise } from "sitemap";

// In-memory cache
let cache = { data: null, timestamp: null };
const CACHE_TTL = 24 * 60 * 60 * 1000;

export const generateSitemap = async (req, res) => {
  // Return cached version if fresh
  if (
    cache.data &&
    cache.timestamp &&
    Date.now() - cache.timestamp < CACHE_TTL
  ) {
    res.header("Content-Type", "application/xml");
    res.header("Cache-Control", "public, max-age=3600");
    return res.send(cache.data);
  }

  try {
    const urls = [];
    const staticPages = [
      { url: "/", changefreq: "daily", priority: 1.0 },
      { url: "/about-us", changefreq: "monthly", priority: 0.7 },
      { url: "/contact", changefreq: "monthly", priority: 0.6 },
      { url: "/contact-us", changefreq: "monthly", priority: 0.6 },
      { url: "/enterprise-contact", changefreq: "monthly", priority: 0.5 },
      { url: "/blog", changefreq: "weekly", priority: 0.6 },
      { url: "/faq", changefreq: "monthly", priority: 0.5 },
      { url: "/landing", changefreq: "weekly", priority: 0.7 },
      { url: "/terms-of-service", changefreq: "yearly", priority: 0.3 },
      { url: "/privacy-policy", changefreq: "yearly", priority: 0.3 },
      { url: "/cookie-policy", changefreq: "yearly", priority: 0.3 },
      { url: "/gdpr-compliance", changefreq: "yearly", priority: 0.3 },
      { url: "/trademark-policy", changefreq: "yearly", priority: 0.3 },
      { url: "/anti-spam-policy", changefreq: "yearly", priority: 0.3 },
      { url: "/compliance", changefreq: "yearly", priority: 0.3 },
      { url: "/ipr-complaints", changefreq: "yearly", priority: 0.3 },
      { url: "/security", changefreq: "yearly", priority: 0.3 },
      {
        url: "/refund-and-cancellation-policy",
        changefreq: "yearly",
        priority: 0.3,
      },
      {
        url: "/grievance-redressal-policy",
        changefreq: "yearly",
        priority: 0.3,
      },
      { url: "/delivery-policy", changefreq: "yearly", priority: 0.3 },
    ];
    urls.push(...staticPages);

    const blogPosts = [
      {
        slug: "ai-rag-agents-future-of-coding-naval-commanders-perspective",
        date: "Jul 21, 2026",
      },
      {
        slug: "how-indias-national-education-policy-transforming-learning",
        date: "Jul 15, 2026",
      },
      {
        slug: "ai-in-the-classroom-2026-from-hype-to-habit",
        date: "Jul 6, 2026",
      },
      {
        slug: "resilience-learning-to-fail-try-again-and-grow",
        date: "Jun 20, 2026",
      },
      {
        slug: "the-ai-shift-in-education-and-why-the-delivery-model-matters",
        date: "Jun 12, 2026",
      },
      {
        slug: "the-future-of-education-in-2026-and-beyond-how-artificial-intelligence-is-transforming-learning-for-the-next-generation",
        date: "Jun 3, 2026",
      },
      {
        slug: "how-personalized-learning-will-replace-one-size-fits-all-education",
        date: "May 25, 2026",
      },
      {
        slug: "financial-literacy-money-skills-for-life",
        date: "May 17, 2026",
      },
      {
        slug: "are-we-teaching-students-to-think-or-just-teaching-them-to-pass",
        date: "May 10, 2026",
      },
      {
        slug: "why-every-student-should-care-about-the-cybersecurity-skills-gap",
        date: "May 1, 2026",
      },
      {
        slug: "speechless-not-clueless-why-stage-fear-hides-what-people-know",
        date: "Apr 24, 2026",
      },
      {
        slug: "how-to-avoid-exam-stress-and-cultivate-leadership-skills-in-kids",
        date: "Apr 16, 2026",
      },
      { slug: "how-to-actually-study-with-ai", date: "Apr 8, 2026" },
      {
        slug: "the-financial-literacy-gap-why-knowing-about-money-is-still-rare-in-2026",
        date: "Mar 26, 2026",
      },
      { slug: "how-to-create-flashcards", date: "Mar 19, 2026" },
      {
        slug: "top-10-skills-every-student-needs-for-the-future",
        date: "Mar 4, 2026",
      },
      {
        slug: "parenting-gen-z-why-today-s-kids-need-a-different-playbook",
        date: "Feb 23, 2026",
      },
      {
        slug: "learning-from-the-best-building-indias-future-through-world-class-education",
        date: "Feb 12, 2026",
      },
    ];
    blogPosts.forEach((post) => {
      urls.push({
        url: `/blog/${post.slug}`,
        changefreq: "monthly",
        priority: 0.6,
        lastmod: new Date(`${post.date} UTC`),
      });
    });

    const SITE_HOSTNAME =
      process.env.SITE_URL ||
      (process.env.NODE_ENV === "development"
        ? "https://stg-ott.ekluvya.guru"
        : "https://ekluvya.guru");

    const stream = new SitemapStream({
      hostname: SITE_HOSTNAME,
    });

    urls.forEach((url) => stream.write(url));
    stream.end();

    const sitemapXml = await streamToPromise(stream).then((data) =>
      data.toString(),
    );

    // Update cache
    cache.data = sitemapXml;
    cache.timestamp = Date.now();

    res.header("Content-Type", "application/xml");
    res.header("Cache-Control", "public, max-age=3600");
    res.send(sitemapXml);
  } catch (error) {
    console.error("Sitemap generation error:", error);
    res.status(500).send("Error generating sitemap");
  }
};

export const invalidateSitemapCache = () => {
  cache.data = null;
  cache.timestamp = null;
};
