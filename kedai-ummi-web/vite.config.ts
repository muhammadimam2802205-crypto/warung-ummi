import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // The Three.js scene is intentionally lazy-loaded as its own chunk.
    chunkSizeWarningLimit: 1000,
  },
})
