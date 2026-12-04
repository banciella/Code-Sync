import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// CS_DEBUG_BUILD=1 (usado no teste do CI) gera build sem minificação,
// para que qualquer erro mostre o nome real da função/arquivo.
const debug = !!process.env.CS_DEBUG_BUILD;

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
      '/socket.io': { target: 'http://localhost:4000', ws: true },
    },
  },
  build: { chunkSizeWarningLimit: 20000, sourcemap: true, minify: debug ? false : 'esbuild' },
});
