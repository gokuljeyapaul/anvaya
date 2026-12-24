import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPartPlayer } from '../../web/src/listening/play-part'
import { createFakePlayer } from '../support/player'

describe('playing part of a recording', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('plays only that part', async () => {
    const player = createFakePlayer()
    await createPartPlayer(player)({ startMs: 500, endMs: 1000 })
    await vi.advanceTimersByTimeAsync(5000)

    expect(player.playing).toBe(false)
    const [[from, to] = [0, 0]] = player.heard
    expect(from).toBe(500)
    expect(to).toBeGreaterThanOrEqual(1000)
    expect(to).toBeLessThan(1040)
  })

  it('moves to the second word when it is tapped during the first', async () => {
    const player = createFakePlayer()
    const play = createPartPlayer(player)
    await play({ startMs: 0, endMs: 1000 })
    await vi.advanceTimersByTimeAsync(200)
    await play({ startMs: 3000, endMs: 4000 })
    await vi.advanceTimersByTimeAsync(5000)

    expect(player.heard).toHaveLength(2)
    expect(player.heard[1]?.[0]).toBe(3000)
    expect(player.heard[1]?.[1]).toBeGreaterThanOrEqual(4000)
  })

  it('stops watching when the recording cannot play', async () => {
    const player = { ...createFakePlayer(), play: () => Promise.reject(new Error('blocked')) }

    await expect(createPartPlayer(player)({ startMs: 0, endMs: 500 })).rejects.toThrow('blocked')
    expect(vi.getTimerCount()).toBe(0)
  })
})
