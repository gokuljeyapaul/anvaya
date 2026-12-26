import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const LOCAL_API = 'http://127.0.0.1:8787'

export default defineConfig({
  plugins: [react()],
  server: {
    // The same as web/, because the API accepts changes only from this address. So only one design runs at a time.
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: LOCAL_API, rewrite: (path) => path.replace(/^\/api/, '') },
      '/files': LOCAL_API,
    },
  },
})
