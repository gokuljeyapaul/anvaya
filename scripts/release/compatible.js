import { Blob } from 'node:buffer'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { compareContracts } from './contract.js'
import { print, stop, summarise, tell } from './github.js'
import { goneOnPurpose, readEverything, whatIsLost } from './kept.js'

/**
 * Whether what people have now goes on working. Run in the code of now.
 *
 *   node scripts/release/compatible.js contract <folder of the last release>
 *   node scripts/release/compatible.js data <folder of the last release> <folder with its databases>
 */
const [what, last = '', kept = ''] = process.argv.slice(2)
const now = join(import.meta.dirname, '../..')
const migrations = await newMigrations()
if (what === 'contract') await compareContract()
else if (what === 'data') await compareData()
else stop('Say contract or data.')

/** In order. Stops when one that has run already was changed or taken away. */
async function newMigrations() {
  const [old, all] = await Promise.all([last, now].map((home) => readdir(join(home, 'db/migrations'))))
  const read = (/** @type {string} */ home, /** @type {string} */ name) =>
    readFile(join(home, 'db/migrations', name), 'utf8')
  for (const name of old ?? []) {
    if (!all?.includes(name)) stop(`The migration ${name} is gone, and has run already where people are.`)
    if ((await read(last, name)) !== (await read(now, name)))
      stop(`The migration ${name} was changed, and has run already where people are. Put it back, and add a new one.`)
  }
  const added = (all ?? []).filter((name) => name.endsWith('.sql') && !old?.includes(name)).toSorted()
  return Promise.all(added.map((name) => read(now, name)))
}

async function compareContract() {
  const [before, after] = await Promise.all(
    [last, now].map(async (home) => JSON.parse(await readFile(join(home, 'docs/openapi.json'), 'utf8'))),
  )
  const { broken, added } = compareContracts(before, after)
  if (broken.length > 0) stop(`Pages that are open now would break:\n\n${broken.map((one) => `- ${one}`).join('\n')}`)
  say(`Pages that are open go on working. Added: ${added.length}.`)
  tell({ migrations: String(migrations.length) })
}

/** Every journey of the last release left its own small database behind. */
async function compareData() {
  const files = (await readdir(kept)).filter((name) => name.endsWith('.tar'))
  if (files.length === 0) stop('The last release left nothing to try this on.')
  const onPurpose = goneOnPurpose(migrations)
  const all = { lost: new Set(), changed: new Set(), rows: 0 }
  for (const name of files) {
    const { lost, changed, rows } = await afterMigrating(await readFile(join(kept, name)), onPurpose)
    for (const one of lost) all.lost.add(one)
    for (const one of changed) all.changed.add(one.replace(/ in \d+ rows$/, ''))
    all.rows += rows
  }
  const listed = (/** @type {Set<string>} */ one) => [...one].map((line) => `- ${line}`).join('\n')
  if (all.changed.size > 0) say(`Told only, because it may be right:\n\n${listed(all.changed)}`)
  if (all.lost.size > 0) stop(`The new migrations lose something:\n\n${listed(all.lost)}`)
  if (all.rows === 0) stop('The last release left only empty databases to try this on.')
  if (onPurpose.length > 0) say(`Gone on purpose: ${onPurpose.join(', ')}.`)
  say(
    `Nothing is lost: ${all.rows} rows in ${files.length} databases, before and after ${migrations.length} migrations.`,
  )
}

/** @param {Buffer} dump @param {string[]} onPurpose */
async function afterMigrating(dump, onPurpose) {
  const db = new PGlite({ loadDataDir: new Blob([new Uint8Array(dump)]) })
  const query = async (/** @type {string} */ sql) => (await db.query(sql)).rows
  try {
    const before = await readEverything(query)
    for (const sql of migrations) await db.exec(sql)
    return whatIsLost(before, await readEverything(query), onPurpose)
  } finally {
    await db.close()
  }
}

function say(/** @type {string} */ text) {
  print(text)
  summarise(text)
}
