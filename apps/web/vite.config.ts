import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // The fonts live outside apps/web, so they are copied in at build time
      // by the `publicDir` alias below rather than imported per component.
      includeAssets: ['favicon.svg', 'icons/*.png'],
      manifest: {
        name: 'Quote - AC & Plumbing',
        short_name: 'Quote',
        description: 'Create quotes on site and send them on WhatsApp.',
        lang: 'en',
        dir: 'ltr',
        theme_color: '#1C5FD0',
        background_color: '#F4F8FC',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Fonts are big-ish; precache them so the app works offline on first
        // flight and never refetches them.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: 'index.html',
        // The public approval page is server-rendered and must never be
        // served from the technician's cache.
        navigateFallbackDenylist: [/^\/q\//, /^\/api\//],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
            handler: 'NetworkOnly',
          },
        ],
      },
      devOptions: {
        // Lets us test install + offline with `npm run dev`.
        enabled: true,
        type: 'module',
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@fonts': path.resolve(__dirname, '../../assets/fonts'),
    },
  },
  server: {
    host: true, // listen on the LAN so a phone can reach it
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:8080', changeOrigin: true },
      // The public quote page and its fonts are served by the backend.
      '^/q/': { target: 'http://localhost:8080', changeOrigin: true },
      '^/q-assets/': { target: 'http://localhost:8080', changeOrigin: true },
    },
  },
  preview: { host: true, port: 4173 },
});
