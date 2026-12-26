import { LINE_CLOSED, LIVE } from '@anvaya/shared'
import { afterEach, expect, it, vi } from 'vitest'
import { MOST_BYTES, MOST_SAID_A_MINUTE } from '../../api/src/integrations/live/switchboard'
import { madeUpLines } from '../support/lines'
import { openScreen } from '../support/open-screen'

afterEach(() => {
  vi.useRealTimers()
})

it('28.9 What a screen sends is ignored, and one that sends much, or something big, is cut off.', () => {
  const lines = madeUpLines()
  const [quiet, loud, big, binary] = [lines.plugs(), lines.plugs(), lines.plugs(), lines.plugs()]
  for (const message of ['hello', '{"ring":"everybody"}', LIVE.ring]) lines.board().said(quiet, message)
  expect(quiet).toMatchObject({ heard: [], closed: null })
  lines.board().said(big, 'x'.repeat(MOST_BYTES + 1))
  lines.board().said(binary, new ArrayBuffer(MOST_BYTES + 1))
  for (let time = 0; time <= MOST_SAID_A_MINUTE; time += 1) lines.board().said(loud, 'hello')
  expect([big.closed, binary.closed, loud.closed]).toEqual(Array(3).fill(LINE_CLOSED.tooMuch))

  // Over many minutes it may say something now and then.
  for (let time = 0; time < 3 * MOST_SAID_A_MINUTE; time += 1) {
    lines.later(10_000)
    lines.board().said(quiet, 'hello')
  }
  expect(quiet).toMatchObject({ heard: [], closed: null })
})

it('28.10 When a screen has reached us for a minute in no way, it covers what others shared, until it has asked again. What is playing may come to its end.', async () => {
  const screen = await openScreen()
  screen.isOffline = true
  screen.line?.closed(1006)
  await vi.advanceTimersByTimeAsync(55_000)
  expect(screen.did).toEqual([])
  await vi.advanceTimersByTimeAsync(10_000)
  // Only covered. Nothing is stopped or thrown away because of a bad connection.
  expect(screen.did).toEqual(['cover'])

  screen.isOffline = false
  screen.says = { gone: [{ kind: 'post', id: 'one' }] }
  await vi.advanceTimersByTimeAsync(10_000)
  expect(screen.did.slice(0, 3)).toEqual(['cover', 'drop one', 'uncover'])
})
