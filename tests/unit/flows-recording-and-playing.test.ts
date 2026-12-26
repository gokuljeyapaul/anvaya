import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPlayer } from '../../web/src/flows/player'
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
    expect(await player.play('story', () => Promise.resolve({ why: 'still_working' }))).toBe('failed')
    expect(player.now()).toEqual({ is: 'failed', what: 'story', why: 'still_working' })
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
