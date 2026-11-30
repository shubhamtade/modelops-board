import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Backend port can be changed if 8000 is busy:  $env:API_PORT=8010; npm run dev
const apiPort = process.env.API_PORT || '8000'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: `http://localhost:${apiPort}`, changeOrigin: true },
      '/ws': { target: `ws://localhost:${apiPort}`, ws: true, changeOrigin: true },
    },
  },
})
