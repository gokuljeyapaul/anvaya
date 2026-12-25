import { expect, it } from 'vitest'
import { join, number, readText } from '../support/made/bytes'
import type { Bytes } from '../support/made/bytes'
import { HIDDEN, hiddenIn } from '../support/made/hidden'
import { box, mp4 } from '../support/made/mp4'
import { WEBM } from '../support/made/voices'
import { opens, sends } from '../support/media'
import { appaIn, appaJoins, arjunAsksAppa, ask, must, QUESTION } from '../support/people'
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

it('only what really gets a private link counts as one, and only for whoever made it', async () => {
  const world = await createWorld({ linksDailyMax: 1 })
  const { circle, arjun, ...asked } = await arjunAsksAppa(world)
  const askAppa = (withoutJoining: boolean) =>
    ask(arjun, { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining })
  expect(await askAppa(true)).toEqual({ ok: false, error: 'too_many_tries' })
  must(await askAppa(false))

  // Once he has joined, nobody makes a link for him, so there is nothing to refuse.
  await appaJoins(world, { circle, arjun, ...asked })
  expect(must(await askAppa(true)).expiresAt).toBeNull()
})

it('nobody makes more links once theirs brought as much as one may keep, and open ones keep their room', async () => {
  const world = await createWorld({ mediaTotalMbMax: 1 })
  const { circle, arjun, linkUrl } = await arjunAsksAppa(world)
  const askAppa = (withoutJoining: boolean) =>
    ask(arjun, { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining })
  const later = world.browser(must(await askAppa(true)).linkUrl)
  const whole = { contentType: 'audio/webm', bytes: 1024 * 1024 } as const
  must(await world.browser(linkUrl)('startAnswerUpload', whole))

  expect(await askAppa(true)).toEqual({ ok: false, error: 'storage_full' })
  must(await askAppa(false))
  must(await later('startAnswerUpload', whole))
  expect(await later('startAnswerUpload', whole)).toEqual({ ok: false, error: 'storage_full' })
})
