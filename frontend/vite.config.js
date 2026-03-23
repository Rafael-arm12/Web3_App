import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    proxy: {
      '/documents': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/verify': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/pptx': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
