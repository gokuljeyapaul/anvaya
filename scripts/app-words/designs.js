import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runnerImport } from 'vite'

const ROOT = join(import.meta.dirname, '../..')
export const copyOf = (/** @type {string} */ design) => join(ROOT, design, 'src/copy')

/** Every design with words of its own, by its folder. */
export const names = () =>
  readdirSync(ROOT).filter((name) => /^web(?:-[a-z]+)*$/u.test(name) && existsSync(join(copyOf(name), 'en.ts')))

/** A TypeScript file, from the root. */
export async function read(/** @type {string} */ path) {
  const { module } = await runnerImport(join(ROOT, path), { configFile: false, logLevel: 'error' })
  return module
}

/** With their words and all their languages. One whose `index.ts` isn't there has no globe yet. */
export async function designs() {
  const ready = names().filter((name) => existsSync(join(copyOf(name), 'index.ts')))
  return Promise.all(
    ready.map(async (name) => {
      const { en, about = {} } = await read(`${name}/src/copy/en.ts`)
      const folder = join(copyOf(name), 'languages')
      const files = existsSync(folder) ? readdirSync(folder).filter((file) => file.endsWith('.json')) : []
      return { name, en, about, files: files.map((file) => JSON.parse(readFileSync(join(folder, file), 'utf8'))) }
    }),
  )
}
