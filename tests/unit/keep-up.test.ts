import { LINE_CLOSED } from '@anvaya/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openScreen } from '../support/open-screen'

const SECOND = 1000
const passes = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * SECOND)
afterEach(() => {
  vi.useRealTimers()
})

describe('an open screen', () => {
  it('asks first without a place to go on from, and then always from the last answer', async () => {
    const screen = await openScreen()
    screen.line?.rang()
    await passes(1)
    expect(screen.asked[0]).toBeUndefined()
    expect(screen.asked.at(-1)).toMatch(/^after \d+$/)
  })

  it('asks when it is rung, and every minute anyway while it has a line', async () => {
    const screen = await openScreen()
    const before = screen.asked.length
    for (let time = 0; time < 9; time += 1) {
      await passes(6)
      screen.line?.answered()
    }
    expect(screen.asked).toHaveLength(before)
    await passes(7)
    expect(screen.asked).toHaveLength(before + 1)
    screen.says = { gone: [{ kind: 'post', id: 'one' }], hasNew: true }
    screen.line?.rang()
    await passes(1)
    expect(screen.did).toEqual(['drop one', 'look'])
  })

  it('asks every few seconds without a line, as often as it was told', async () => {
    const screen = await openScreen({ hasLive: false })
    const before = screen.asked.length
    await passes(20)
    expect(screen.asked.length - before).toBe(4)
    screen.says = { askAgainInSeconds: 10 }
    await passes(5)
    const slower = screen.asked.length
    // The answers after it say 5 again.
    await passes(9)
    expect(screen.asked).toHaveLength(slower)
    await passes(1)
    expect(screen.asked).toHaveLength(slower + 1)
  })

  it('asks once more after an answer when it was rung meanwhile, and not once for each ring', async () => {
    const screen = await openScreen()
    const before = screen.asked.length
    let letGo: () => void = () => undefined
    screen.before = () =>
      new Promise((resolve) => {
        letGo = resolve
      })
    for (let time = 0; time < 5; time += 1) screen.line?.rang()
    await passes(1)
    expect(screen.asked).toHaveLength(before + 1)
    screen.before = () => Promise.resolve()
    letGo()
    await passes(1)
    expect(screen.asked).toHaveLength(before + 2)
  })

  it('drops everything when it has to start anew, before it asks for anything', async () => {
    const screen = await openScreen()
    screen.says = { startAnew: true }
    screen.line?.rang()
    await passes(1)
    expect(screen.did).toEqual(['drop everything', 'look'])
  })

  it('asks nothing while it is hidden, and at once when it is back', async () => {
    const screen = await openScreen()
    screen.keepUp.rest()
    const before = screen.asked.length
    expect(screen.line).toBeNull()
    await passes(20)
    expect(screen.asked).toHaveLength(before)
    screen.keepUp.wake()
    await passes(1)
    // Once because it is back, and perhaps once more because the line is open.
    expect([1, 2]).toContain(screen.asked.length - before)
    expect(screen.line).not.toBeNull()
    expect(screen.did).toEqual([])
  })

  it('is covered when it is back after more than a minute, until it has asked', async () => {
    const screen = await openScreen()
    screen.keepUp.rest()
    await passes(61)
    screen.says = { gone: [{ kind: 'memory', id: 'one' }] }
    screen.keepUp.wake()
    expect(screen.did).toEqual(['cover'])
    await passes(1)
    expect(screen.did).toEqual(['cover', 'drop one', 'uncover'])
  })

  it('connects again after pauses that grow, up to a minute', async () => {
    const screen = await openScreen()
    screen.isOffline = true
    screen.line?.closed(1006)
    const before = screen.connected
    await passes(60)
    const first = screen.connected - before
    expect(first).toBeGreaterThan(2)
    expect(first).toBeLessThan(10)
    await passes(600)
    const known = screen.connected
    await passes(300)
    expect(screen.connected - known).toBeGreaterThanOrEqual(4)
    expect(screen.connected - known).toBeLessThanOrEqual(11)
  })

  it('doesn’t connect again when it was cut off for saying too much, and still asks', async () => {
    const screen = await openScreen()
    const [connected, asked] = [screen.connected, screen.asked.length]
    screen.line?.closed(LINE_CLOSED.tooMuch)
    await passes(60)
    expect(screen.connected).toBe(connected)
    expect(screen.asked.length - asked).toBeGreaterThanOrEqual(11)
  })

  it('asks at once when it was signed out, since the answer to that says so', async () => {
    const screen = await openScreen()
    const asked = screen.asked.length
    screen.line?.closed(LINE_CLOSED.signedOut)
    await passes(1)
    expect(screen.asked.length).toBeGreaterThan(asked)
  })
})
