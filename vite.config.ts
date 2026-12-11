import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

export default defineConfig({
  base: process.env.BUSBUDS_BASE_PATH || './',
  plugins: [react(), tailwind()],
});
