import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const acornTarget = process.env.VITE_ACORN_TARGET ?? 'http://127.0.0.1:7780';
const agentTarget = process.env.VITE_AGENT_TARGET ?? 'http://127.0.0.1:7780';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: acornTarget,
        changeOrigin: true,
        ws: true,
      },
      '/agent': {
        target: agentTarget,
        changeOrigin: true,
      },
      '/connect': {
        target: acornTarget,
        changeOrigin: true,
      },
      '/hooks': {
        target: acornTarget,
        changeOrigin: true,
      },
    },
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    sourcemap: true,
    // vendor-livekit is lazy-loaded only when Voice Mode opens (~617 kB); eager index chunk is ~106 kB.
    chunkSizeWarningLimit: 650,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/livekit-client')) {
            return 'vendor-livekit';
          }
          if (id.includes('node_modules/@shoelace-style') || id.includes('node_modules/@lit')) {
            return 'vendor-shoelace';
          }
          if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/')) {
            return 'vendor-react';
          }
          return undefined;
        },
      },
    },
  },
});
