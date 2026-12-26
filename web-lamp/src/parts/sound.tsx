import type { PlayerState } from '../../../web/src/flows'
import { useWords } from '../copy'
import { Icon } from './icons'

export const isOn = (sound: PlayerState, what: string) =>
  (sound.is === 'playing' || sound.is === 'loading') && sound.what === what

interface PlayProps {
  sound: PlayerState
  /** As the flow names it. */
  what: string
  label: string
  play: () => void
  stop: () => void
  step?: string
  /** `lamp` is the one big light of a page. `others` is the voice of whoever adds to a story. */
  look?: 'lamp' | 'others'
}

/** A light with a voice in it. It stops when it is pressed again. */
export function PlayButton({ sound, what, label, play, stop, step, look }: PlayProps) {
  const copy = useWords()
  const on = isOn(sound, what)
  return (
    <button
      className={`light ${look ?? ''}`}
      aria-label={on ? copy.stop : label}
      onClick={on ? stop : play}
      data-step={step}
    >
      <Icon name={on ? 'stop' : 'play'} />
    </button>
  )
}

/** Why nothing is heard. */
export function SoundTrouble({ sound, what }: { sound: PlayerState; what?: string }) {
  const copy = useWords()
  const isHere = sound.is === 'failed' && (what === undefined || sound.what === what)
  return <p role="status">{isHere && copy.sound[sound.why]}</p>
}
