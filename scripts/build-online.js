import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { stripVTControlCharacters } from 'node:util'
import { build } from 'vite'
import { whatIsMissing } from './release/complete.js'
import { chosenDesign } from './release/design.js'

/**
 * Builds the website that goes online: the design that online.json says, where api/wrangler.jsonc looks for it. Release
 * and Deploy stop here when that design isn't there, can't be built, or isn't complete and would be in front.
 *
 *   npm run build:online [-- <another folder>]
 */
const ROOT = join(import.meta.dirname, '..')
const to = resolve(process.argv[2] ?? join(ROOT, 'dist/website'))

try {
  const { design, isInFront } = chosenDesign()
  const root = join(ROOT, design.folder)
  mkdirSync(to, { recursive: true })
  await build({
    ...{ root, configFile: join(root, 'vite.config.ts'), logLevel: 'silent' },
    build: { outDir: to, emptyOutDir: true, chunkSizeWarningLimit: 2000 },
  }).catch((error) => {
    throw new Error(`${design.name} can’t be built: ${firstLine(error.message)}`)
  })
  const missing = whatIsMissing(to)
  if (missing.length > 0) {
    const lacks = `${design.name} isn’t complete. It lacks ${missing.join(', and ')}.`
    if (isInFront) throw new Error(`${lacks} So it can’t be at the front page.`)
    say(`${lacks} That stops nothing while the teaser is in front.`)
  }
  say(`Built: ${design.name}, ${isInFront ? 'for the front page' : 'behind the teaser'}.`)
} catch (error) {
  say(error.message)
  process.exitCode = 1
}

function firstLine(text) {
  const lines = stripVTControlCharacters(text).split('\n')
  return lines.find((line) => line.trim() !== '' && !/^\W*Build failed/.test(line))?.replaceAll(`${ROOT}/`, '') ?? ''
}

function say(text) {
  process.stdout.write(`${text}\n`)
}
