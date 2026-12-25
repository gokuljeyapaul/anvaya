import { expect, it } from 'vitest'
import { join, number, readText } from '../support/made/bytes'
import type { Bytes } from '../support/made/bytes'
import { HIDDEN, hiddenIn } from '../support/made/hidden'
import { box, mp4 } from '../support/made/mp4'
import { WEBM } from '../support/made/voices'
import { opens, sends } from '../support/media'
import { appaJoins, arjunAsksAppa, must } from '../support/people'
import { createWorld } from '../support/world'

it('somebody who joins has a share of their own, whatever was sent through the links', async () => {
  const world = await createWorld({ mediaDailyFilesMax: 1 })
  const asked = await arjunAsksAppa(world)
  const link = world.browser(asked.linkUrl)
  must(await link('startAnswerUpload', WEBM))
  expect(await link('startAnswerUpload', WEBM)).toEqual({ ok: false, error: 'too_many_files' })

  const appa = await appaJoins(world, asked)
  must(await appa('startUpload', WEBM))
  expect(await appa('startUpload', WEBM)).toEqual({ ok: false, error: 'too_many_files' })
  must(await asked.arjun('startUpload', WEBM))
})

/** Makes the description of the pictures longer, and with it every box around it. The index is last, so nothing moves. */
function withABoxInItsPictures(words: string): Bytes {
  const film = mp4()
  const text = readText(film)
  const more = box('Xplc', words)
  const at = text.indexOf('avc1') + 82
  const larger = film.slice()
  for (const around of ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsd', 'avc1']) {
    const from = text.indexOf(around) - 4
    const size = new DataView(film.buffer, film.byteOffset).getUint32(from)
    larger.set(number(size + more.length, 4), from)
  }
  return join(larger.subarray(0, at), more, larger.subarray(at))
}

it('a film keeps nothing that we do not know in the description of its pictures', async () => {
  const world = await createWorld()
  const { arjun } = await arjunAsksAppa(world)
  const kind = { kind: 'video', contentType: 'video/mp4' }
  const opened = await opens(world, arjun, await sends(world, arjun, withABoxInItsPictures(HIDDEN.place), kind))
  expect(readText(opened?.bytes ?? new Uint8Array())).toContain('avc1')
  expect(hiddenIn(opened?.bytes ?? new Uint8Array())).toEqual([])
})
