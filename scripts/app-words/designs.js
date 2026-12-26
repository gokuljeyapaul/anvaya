import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runnerImport } from 'vite'
import { DESIGNS } from '../integrate/designs.js'
import { chosenDesign } from '../release/design.js'
import { ask, say, today } from './terminal.js'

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

/**
 * Whose languages a design shows: its own, or else those of a design it is made of.
 *
 * @param {string} name
 * @param {(folder: string) => boolean} hasAny
 */
export const languagesOf = (name, hasAny = (folder) => existsSync(join(copyOf(folder), 'languages'))) =>
  DESIGNS.find(({ folder }) => folder === name)?.madeOf.find(hasAny) ?? name

/** With their words and all their languages. One whose `index.ts` isn't there has no globe yet. */
export async function designs() {
  const online = chosenDesign().design.folder
  const ready = names().filter((name) => existsSync(join(copyOf(name), 'index.ts')))
  return Promise.all(
    ready.map(async (name) => {
      const { en, about = {} } = await read(`${name}/src/copy/en.ts`)
      const folder = join(copyOf(languagesOf(name)), 'languages')
      const files = existsSync(folder) ? readdirSync(folder).filter((file) => file.endsWith('.json')) : []
      const known = files.map((file) => JSON.parse(readFileSync(join(folder, file), 'utf8')))
      return { name, en, about, files: known, isOnline: name === online }
    }),
  )
}

/** What translating or reading a design needs, or null when there is no such design. */
export async function needsOf(
  /** @type {string[]} */ [language, design = 'web'],
  script = 'scripts/app-words/main.ts',
) {
  if (!names().includes(design)) {
    say(`There is no design called ${design}.`)
    return null
  }
  const others = names().filter((name) => name !== design)
  const { en, about = {} } = await read(`${design}/src/copy/en.ts`)
  const given = { folder: copyOf(design), others: others.map(copyOf), en, about, language, today, say, ask }
  return { module: await read(script), given: { ...given, settings: process.env, send: fetch } }
}
