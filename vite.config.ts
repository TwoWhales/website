import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  // This is the critical fix for GitHub Pages:
  // It forces assets to use relative paths (e.g. "./script.js") instead of absolute paths ("/")
  base: './',
  build: {
    // Two pages: the home page (/) and the shop (/shop/)
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        shop: resolve(__dirname, 'shop/index.html'),
      },
    },
  },
});
