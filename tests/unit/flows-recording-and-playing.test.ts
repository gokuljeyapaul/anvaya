import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPlayer } from '../../web/src/flows/player'
import type { Address } from '../../web/src/flows/player'
import { createRecorder } from '../../web/src/flows/recorder'
import { fakeMicrophone, fakeSound, VOICE } from '../support/flows'

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('recording', () => {
  it('shows the time left, and gives the recording when they stop', async () => {
    const microphone = fakeMicrophone()
    const recorder = createRecorder(() => 60, microphone.listen)
    await recorder.start()
    await vi.advanceTimersByTimeAsync(5000)
    expect(recorder.now()).toEqual({ is: 'recording', seconds: 5, secondsLeft: 55 })
    await recorder.stop()
    expect(recorder.now()).toEqual({ is: 'recorded', recording: VOICE })
    expect(microphone.isOpen).toBe(false)
  })

  it('stops by itself when the time is up, and loses nothing', async () => {
    const recorder = createRecorder(() => 60, fakeMicrophone().listen)
    await recorder.start()
    await vi.advanceTimersByTimeAsync(60_500)
    expect(recorder.now()).toEqual({ is: 'recorded', recording: VOICE })
  })

  it('says so when the phone doesn’t let us listen, and can be tried again', async () => {
    const microphone = fakeMicrophone()
    microphone.allowed = false
    const recorder = createRecorder(() => 60, microphone.listen)
    await recorder.start()
    expect(recorder.now()).toEqual({ is: 'no_microphone' })
    microphone.allowed = true
    await recorder.start()
    expect(recorder.now()).toMatchObject({ is: 'recording' })
  })

  it('takes two quick taps for a mistake, not for a recording', async () => {
    const recorder = createRecorder(() => 60, fakeMicrophone().listen)
    await recorder.start()
    await vi.advanceTimersByTimeAsync(300)
    await recorder.stop()
    expect(recorder.now()).toEqual({ is: 'empty', tooShort: true })
  })

  it('closes the microphone when the page closes, also while the phone still asks', async () => {
    const microphone = fakeMicrophone()
    const recorder = createRecorder(() => 60, microphone.listen)
    await recorder.start()
    recorder.close()
    await vi.advanceTimersByTimeAsync(0)
    expect(microphone.isOpen).toBe(false)

    const asking = recorder.start()
    recorder.close()
    await asking
    await vi.advanceTimersByTimeAsync(0)
    expect(microphone.isOpen).toBe(false)
  })
})

describe('playing', () => {
  it('plays one sound at a time, and says which', async () => {
    const sound = fakeSound()
    const player = createPlayer(() => sound)
    const first = player.play('story', 'https://files.test/story')
    await vi.advanceTimersByTimeAsync(0)
    sound.currentTime = 1.2
    await vi.advanceTimersByTimeAsync(100)
    expect(player.now()).toEqual({ is: 'playing', what: 'story', atMs: 1200 })

    const second = player.play('question', 'https://files.test/question')
    expect(await first).toBe('stopped')
    await vi.advanceTimersByTimeAsync(0)
    expect(sound.src).toBe('https://files.test/question')
    sound.end()
    expect(await second).toBe('ended')
    expect(player.now()).toEqual({ is: 'quiet' })
  })

  it('asks for the address each time, and says why when there is none', async () => {
    const player = createPlayer(fakeSound)
    expect(await player.play('story', () => Promise.resolve({ why: 'offline' }))).toBe('failed')
    expect(player.now()).toEqual({ is: 'failed', what: 'story', why: 'offline' })
  })

  it('waits calmly for a sound that is being made ready, and then plays it by itself', async () => {
    const sound = fakeSound()
    const player = createPlayer(() => sound)
    let address: Address = { why: 'still_working' }
    const seen = vi.fn()
    player.watch(() => {
      seen(player.now().is)
    })
    const played = player.play('story', () => Promise.resolve(address))
    await vi.advanceTimersByTimeAsync(5000)
    expect(player.now()).toEqual({ is: 'loading', what: 'story', gettingReady: true })
    address = { url: 'https://files.test/story' }
    await vi.advanceTimersByTimeAsync(2000)
    expect(player.now()).toMatchObject({ is: 'playing', what: 'story' })
    expect(seen).not.toHaveBeenCalledWith('failed')
    sound.end()
    expect(await played).toBe('ended')
  })

  it('stops waiting for it when they stop, or play something else', async () => {
    const sound = fakeSound()
    const player = createPlayer(() => sound)
    const ask = vi.fn(() => Promise.resolve({ why: 'still_working' as const }))
    const played = player.play('story', ask)
    await vi.advanceTimersByTimeAsync(1000)
    void player.play('question', 'https://files.test/question')
    expect(await played).toBe('stopped')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(player.now()).toMatchObject({ is: 'playing', what: 'question' })
    expect(ask).toHaveBeenCalledTimes(1)
    player.stop()
  })

  it('says at last that it takes too long, and still not that it went wrong', async () => {
    const player = createPlayer(fakeSound)
    const played = player.play('story', () => Promise.resolve({ why: 'still_working' }))
    await vi.advanceTimersByTimeAsync(130_000)
    expect(await played).toBe('failed')
    expect(player.now()).toEqual({ is: 'failed', what: 'story', why: 'still_working' })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('asks for one more tap when the phone wants one, and then plays at once', async () => {
    const sound = fakeSound()
    sound.refuses = 'NotAllowedError'
    const address = vi.fn(() => Promise.resolve({ url: 'https://files.test/story' }))
    const player = createPlayer(() => sound)
    expect(await player.play('story', address)).toBe('failed')
    expect(player.now()).toEqual({ is: 'failed', what: 'story', why: 'tap_again' })
    sound.refuses = null
    void player.play('story', address)
    expect(sound.isPlaying).toBe(true)
    expect(address).toHaveBeenCalledTimes(1)
  })

  it('says so when the sound is broken', async () => {
    const sound = fakeSound()
    const player = createPlayer(() => sound)
    const played = player.play('question', 'https://files.test/broken')
    await vi.advanceTimersByTimeAsync(0)
    sound.onerror?.(new Event('error'))
    expect(await played).toBe('failed')
    expect(player.now()).toEqual({ is: 'failed', what: 'question', why: 'failed' })
  })
})
