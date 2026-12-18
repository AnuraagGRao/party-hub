import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const BUILD_ID = Date.now().toString(36);

function emitVersionJson(): Plugin {
  return {
    name: 'party-hub-version-json',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ buildId: BUILD_ID })
      });
    }
  };
}

export default defineConfig({
  plugins: [react(), emitVersionJson()],
  define: {
    __APP_BUILD_ID__: JSON.stringify(BUILD_ID)
  },
  server: {
    port: 5174,
    host: true,
    proxy: {
      '/api': 'http://127.0.0.1:8787',
      '/health': 'http://127.0.0.1:8787',
      '/ws': {
        target: 'ws://127.0.0.1:8787',
        ws: true
      }
    }
  }
});
