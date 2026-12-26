import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { print, pullNumber, runId, setting, upload } from './github.js'
import { standingStill } from './now.js'
import { findOrMake, takeAway } from './release.js'
import { assetName, isFine, kindOf } from './untrusted.js'

const FILES_MAX = 150

if ((await standingStill()) !== 'owners') {
  print('This isn’t for owners any more, or there is a newer commit, so nothing is kept.')
  process.exit()
}

// The folder comes from the job that ran the pull request's code. A file is looked at before it is read, and never run.
const folder = setting('FILM')
const run = { number: pullNumber(), run: runId() }
const names = readdirSync(folder)
  .filter((name) => {
    const file = lstatSync(join(folder, name))
    return file.isFile() && file.size <= (kindOf(name)?.most ?? -1)
  })
  .slice(0, FILES_MAX)

const release = await findOrMake()
let kept = 0
for (const name of names) {
  const bytes = readFileSync(join(folder, name))
  if (!isFine(name, bytes)) continue
  await upload(release, assetName(run, name), kindOf(name).type, new Uint8Array(bytes))
  kept += 1
}
const gone = await takeAway(run.number, assetName(run, ''))
print(`${String(kept)} files are kept, and ${String(gone)} old ones are gone.`)
