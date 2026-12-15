// npm run dev:local-api: the dev SSR host proxying /api to the throwaway local backend (backend: npm run dev:local).
process.env.BACKEND_URL = process.env.DEV_LOCAL_API_URL || 'http://localhost:5001';
await import('./dev.js');
