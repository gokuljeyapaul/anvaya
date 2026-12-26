import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { print, pullNumber, runId, setting } from './github.js'
import { linkedIn } from './linked.js'
import { standingStill } from './now.js'
import { assets, findOrMake, isWhole, takeAway } from './release.js'
import { sendAll } from './send.js'
import { allOf, assetName, isFine, kindOf } from './untrusted.js'

/** Nine films of one design have about 130, and a tour 60. There can be two designs with both, or three without. */
const FILES_MAX = 400

if ((await standingStill()) !== 'owners') {
  print('This isn’t for owners any more, or there is a newer commit, so nothing is kept.')
  process.exit()
}

// The folder comes from the job that ran the pull request's code. A file is looked at before it is read, and never run.
const folder = setting('FILM')
const run = { number: pullNumber(), run: runId() }
const read = (/** @type {string} */ name) => readFileSync(join(folder, name))
const names = readdirSync(folder)
  .filter((name) => {
    const file = lstatSync(join(folder, name))
    return file.isFile() && file.size <= (kindOf(name)?.most ?? -1) && isFine(name, read(name))
  })
  .slice(0, FILES_MAX)

const files = names.map((name) => ({
  ...{ name: assetName(run, name), type: String(kindOf(name).type) },
  read: () => new Uint8Array(read(name)),
}))
await sendAll(await findOrMake(), files)

// What GitHub has now is what counts, not what we sent.
const there = new Set((await assets()).filter(isWhole).map(({ name }) => name))
const isThere = (/** @type {string} */ name) => there.has(assetName(run, name))
const linked = linkedIn(folder)
const missing = linked.filter((name) => !isThere(name))
// Somebody else may have chosen these names, so they are only counted.
const others = names.filter((name) => !isThere(name) && !linked.includes(name)).length
for (const name of missing) print(`Missing: ${name}`)
if (missing.length + others > 0) {
  print(`::error::${String(missing.length + others)} files aren’t there, so the comment can’t lead to them.`)
  process.exitCode = 1
}

const isOfThisRun = (/** @type {string} */ name) => name.startsWith(assetName(run, ''))
const gone = await takeAway(({ name }) => name.startsWith(allOf(run.number)) && !isOfThisRun(name))
print(`${String(names.filter(isThere).length)} files are kept, and ${String(gone)} old ones are gone.`)
