import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Hasil build ditulis ke dist/ agar dapat dipaketkan oleh Docker/Nginx.
export default defineConfig({
  plugins: [react()],
  base: '/admin/',
  build: { outDir: 'dist', emptyOutDir: true },
  server: {
    port: 5173,
    // npm run dev: panggilan /api diteruskan ke backend Docker (port 3100).
    proxy: { '/api': 'http://localhost:3100' },
  },
});