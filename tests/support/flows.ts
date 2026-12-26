import type { EndpointName, RequestInput } from '@anvaya/shared'
import type { Call, Result } from '../../web/src/api/client'
import type { Passkeys } from '../../web/src/flows/passkeys'
import type { Sound } from '../../web/src/flows/player'
import type { Recording } from '../../web/src/recording/microphone'

type Answers = Partial<Record<EndpointName, unknown>>

/** A backend that says what a test wants. What it wasn't told, it can't reach. */
export function scripted(answers: Answers) {
  const asked: { name: EndpointName; input: unknown }[] = []
  const call: Call = <K extends EndpointName>(name: K, input: RequestInput<K>) => {
    asked.push({ name, input })
    const answer = name in answers ? answers[name] : no('offline')
    return Promise.resolve(answer as Result<never>)
  }
  return { call, answers, asked, times: (name: EndpointName) => asked.filter((one) => one.name === name).length }
}

export const yes = (data: unknown) => ({ ok: true, data })
export const no = (error: string) => ({ ok: false, error })

export const VOICE: Recording = { audio: new Blob(['a made-up voice']), contentType: 'audio/webm' }

/** An old phone, that can't keep any. */
export const NO_PASSKEYS: Passkeys = {
  possible: () => false,
  deviceName: () => 'Phone',
  create: () => Promise.reject(new Error('This phone keeps no passkeys')),
  use: () => Promise.reject(new Error('This phone keeps no passkeys')),
}

/** A phone's microphone. `isOpen` is whether it listens right now. */
export function fakeMicrophone(recording: Recording = VOICE) {
  const microphone = {
    isOpen: false,
    allowed: true,
    listen: () => {
      if (!microphone.allowed) return Promise.reject(new DOMException('No', 'NotAllowedError'))
      microphone.isOpen = true
      return Promise.resolve(() => {
        microphone.isOpen = false
        return Promise.resolve(recording)
      })
    },
  }
  return microphone
}

/** An <audio> element. The test says when it ends. */
export function fakeSound() {
  const sound = {
    src: '',
    currentTime: 0,
    onended: null as Sound['onended'],
    onerror: null as Sound['onerror'],
    isPlaying: false,
    refuses: null as string | null,
    play: () => {
      if (sound.refuses) return Promise.reject(new DOMException('No', sound.refuses))
      sound.isPlaying = true
      return Promise.resolve()
    },
    pause: () => {
      sound.isPlaying = false
    },
    end: () => {
      sound.isPlaying = false
      sound.onended?.(new Event('ended'))
    },
  }
  return sound
}
