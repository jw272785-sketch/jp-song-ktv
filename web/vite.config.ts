import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { ktvApiPlugin } from './server/apiPlugin';

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react(), ktvApiPlugin()],
  server: {
    host: true,
    port: 5173,
  },
});
