import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const LOCAL_API = 'http://127.0.0.1:8787'

export default defineConfig({
  plugins: [react()],
  // The oldest phones we work on, as docs/FRONTEND.md says. Without it, styles for small screens are left out there.
  build: { target: ['safari15.4', 'chrome108'] },
  server: {
    // The API accepts changes only from this address, so never move quietly to another.
    port: 5173,
    strictPort: true,
    // One address for the page, the API and the files, as when it is live. The session cookie depends on it.
    proxy: {
      '/api': { target: LOCAL_API, ws: true, rewrite: (path) => path.replace(/^\/api/, '') },
      '/files': LOCAL_API,
    },
  },
})
