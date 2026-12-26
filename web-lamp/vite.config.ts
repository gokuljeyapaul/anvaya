import react from '@vitejs/plugin-react'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig } from 'vite'
import type { LanguageFile } from '../web/src/flows/words'

const LOCAL_API = 'http://127.0.0.1:8787'

/** One set of words for both designs. */
const FOLDER = join(import.meta.dirname, '../web-grey/src/copy/languages')

/** The files that the globe may offer. UNCHECKED_LANGUAGES=yes also shows those that nobody has checked, to try them. */
function offered(): string[] {
  const files = existsSync(FOLDER) ? readdirSync(FOLDER).filter((file) => file.endsWith('.json')) : []
  const isChecked = (file: string) =>
    (JSON.parse(readFileSync(join(FOLDER, file), 'utf8')) as LanguageFile).byAi.checked !== null
  return process.env.UNCHECKED_LANGUAGES === 'yes' ? files : files.filter(isChecked)
}

export default defineConfig({
  define: { 'import.meta.env.OFFERED_LANGUAGES': JSON.stringify(offered()) },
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
