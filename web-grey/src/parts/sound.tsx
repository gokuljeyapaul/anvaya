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
  round?: boolean
}

/** Plays, and stops when it is pressed again. */
export function PlayButton({ sound, what, label, play, stop, step, round = false }: PlayProps) {
  const copy = useWords()
  const on = isOn(sound, what)
  return (
    <button
      className={round ? 'round' : 'play'}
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
  return (
    <p role="status" className="small">
      {isHere && copy.sound[sound.why]}
    </p>
  )
}
