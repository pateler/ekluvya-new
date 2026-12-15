# Parent and teacher API

The contract for the parent and teacher API (routes, inputs, responses, errors, rate limits, privacy allow-list and data model findings) is kept in one file only: [`_archive/docs/old-new-switch/PARENT-TEACHER-API.md`](../../_archive/docs/old-new-switch/PARENT-TEACHER-API.md).

There is one copy so the frontend and backend cannot drift apart. `npm run check:contract` checks the frontend's calls against the mounted routes.
