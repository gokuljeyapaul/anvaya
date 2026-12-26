import { setTimeout as sleep } from 'node:timers/promises'
import { must, print, setting, upload } from './github.js'
import { assets } from './release.js'

/** GitHub doesn't like many at once. */
const AT_ONCE = 4
/** No file is begun after this, so that there is time to look what came, and to say so. */
export const SENDS_WITHIN_MS = 6 * 60_000
/** Before each new try. GitHub asks for a minute when it was too much, unless it says how long. */
const FIRST_WAIT_MS = 2000
const WAITS = [1, 5, 30]
const TOO_MUCH = [403, 429]

/** Of a try that went wrong, half a file can be left, and then its name is taken. @param {string} name */
async function takeHalfAway(name) {
  for (const one of (await assets()).filter((one) => one.name === name))
    await must('DELETE', `/releases/assets/${one.id}`)
}

/** @typedef {{ name: string, type: string, read: () => Uint8Array<ArrayBuffer> }} File */

/**
 * One file, tried again when it goes wrong. Whether it came is seen afterwards, in what GitHub has.
 *
 * @param {number} release
 * @param {File} file
 * @param {number} until
 */
async function send(release, { name, type, read }, until) {
  const first = Number(setting('WAITS_MS')) || FIRST_WAIT_MS
  for (const times of [...WAITS, 0]) {
    if (Date.now() > until) return
    const { status, wait } = await upload(release, name, type, read()).catch(() => ({ status: 0, wait: 0 }))
    if (status === 201) return
    print(`GitHub answered ${String(status)} to a file.`)
    if (times === 0) return
    const longest = TOO_MUCH.includes(status) ? (WAITS.at(-1) ?? 0) : times
    const ms = wait > 0 ? wait : first * longest
    if (Date.now() + ms > until) return
    await sleep(ms)
    await takeHalfAway(name).catch(() => {})
  }
}

/** Some at a time. @param {number} release @param {File[]} files */
export async function sendAll(release, files) {
  const until = Date.now() + SENDS_WITHIN_MS
  const left = [...files]
  const sender = async () => {
    for (let file = left.shift(); file; file = left.shift()) await send(release, file, until)
  }
  await Promise.all(Array.from({ length: AT_ONCE }, sender))
}
