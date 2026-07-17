import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Dev server proxies /api → FastAPI backend on :8080 (CONTRACTS.md §8).
// If the backend is down, the app auto-falls back to the bundled replay
// (src/assets/replay_usa.jsonl, imported with ?raw so it ships in the bundle).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
})
