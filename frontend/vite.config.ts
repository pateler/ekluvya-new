import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig(({ mode }) => {
  // Only these PUBLIC old-site (CRA) names are mapped into the browser build, one by one. Never map secrets
  // such as REACT_APP_STUDIO_ENCRYPTION_KEY.
  const env = loadEnv(mode, import.meta.dirname, '');
  const cdnUrl = env.VITE_CDN_URL || env.REACT_APP_CDN_URL || '';
  return {
    plugins: [react()],
    define: { 'import.meta.env.VITE_CDN_URL': JSON.stringify(cdnUrl) },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, 'src'),
      },
    },
    ssr: {
      noExternal: ['react-helmet-async'],
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/')) {
              return 'react-vendor';
            }
          },
        },
      },
    },
  };
});
