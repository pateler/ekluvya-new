import React from 'react';
import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router';
import { Button } from '@/components/ui/Button';

export const NotFoundPage: React.FC = () => (
  <>
    <Helmet>
      <title>Page Not Found — Ekluvya</title>
      <meta name="robots" content="noindex" />
    </Helmet>
    <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-20 text-center">
      <p className="text-sm font-bold uppercase tracking-wider text-accent">404 Error</p>
      <h1 className="type-h2 mt-2 text-ink">We couldn’t find that page</h1>
      <p className="mt-2 text-sm text-ink-muted">
        Explore our classes, JEE/NEET hubs, or start with a free sample lesson.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link to="/">
          <Button>Back to Home</Button>
        </Link>
        <Link to="/courses">
          <Button variant="outline">Browse Courses</Button>
        </Link>
      </div>
    </div>
  </>
);
