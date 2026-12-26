import { Buffer } from 'node:buffer'
import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isFine, kindOf } from '../integrate/untrusted.js'

/** One film of the app has eight flows, with about ten pictures each. */
const FILES_MAX = 150
/** Around everything in a note that leads to one of these files, so that it can be taken out again. */
export const [BEGINS, ENDS] = ['<!-- film -->', '<!-- /film -->']

/**
 * The pictures and films that the job which plays the app left behind. A file is looked at before it is read, never run,
 * and only taken when it has one of our names and is what that name says.
 *
 * @param {string} folder
 */
export function filmFiles(folder) {
  return namesIn(folder)
    .filter((name) => {
      const file = lstatSync(join(folder, name))
      return file.isFile() && file.size <= (kindOf(name)?.most ?? -1)
    })
    .slice(0, FILES_MAX)
    .map((name) => ({ name, type: String(kindOf(name).type), bytes: new Uint8Array(readFileSync(join(folder, name))) }))
    .filter(({ name, bytes }) => isFine(name, Buffer.from(bytes)))
}

/** @param {string} folder */
function namesIn(folder) {
  try {
    return readdirSync(folder)
  } catch {
    // The film never got as far as leaving anything.
    return []
  }
}

/** The note without what leads to the files. @param {string} note */
export function withoutFilm(note) {
  const [before, rest = ''] = [note.split(BEGINS)[0] ?? '', note.split(ENDS).slice(1).join(ENDS)]
  return note.includes(BEGINS)
    ? `${before}The film was made, but it couldn’t be kept here. The run has it for 7 days.${rest}`
    : note
}
