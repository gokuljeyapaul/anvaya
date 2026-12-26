import type { PlayerState, RecorderState } from '../../../web/src/flows'
import { useWords } from '../copy'
import type { Said } from '../copy'
import { Icon } from './icons'
import { isOn, SoundTrouble } from './sound'

interface TalkProps {
  recorder: RecorderState
  sound: PlayerState
  secondsAllowed: number
  /** Which flow this is part of. It begins the names of the steps. */
  part: 'ask' | 'answer' | 'post' | 'side' | 'voice'
  /** What it says before they press. */
  idle?: string
  /** How long it may be, where minutes don't say it. */
  limit?: string
  flow: {
    record: () => Promise<void>
    stop: () => Promise<void>
    playBack: () => void
    quiet: () => void
    recordAgain: () => void
  }
}

/** The one big button: press to talk, press to stop, press to hear it. */
export function Talk({ recorder, sound, secondsAllowed, part, idle, limit, flow }: TalkProps) {
  const copy = useWords()
  const looks = lookOf(recorder, isOn(sound, 'mine'), flow, copy)
  return (
    <div className={`col middle ${recorder.is === 'recorded' ? '' : 'in-sight'}`}>
      <button
        className={`round ${recorder.is === 'recording' ? 'listening' : ''}`}
        aria-label={looks.label}
        onClick={looks.press}
        data-step={`${part}.${looks.step}`}
      >
        <Icon name={looks.icon} />
      </button>
      {recorder.is === 'recording' && (
        <p className="time">
          {clock(recorder.seconds)}
          <span className="small soft"> · {copy.recording.left({ time: clock(recorder.secondsLeft) })}</span>
        </p>
      )}
      <div role="status">
        <b>{titleOf(recorder, idle ?? copy.recording.idle, copy)}</b>
        <p className="small soft">
          {noteOf(recorder, limit ?? copy.recording.upTo({ count: Math.round(secondsAllowed / 60) }), copy)}
        </p>
      </div>
      {recorder.is === 'recorded' && (
        <>
          <SoundTrouble sound={sound} what="mine" />
          <button className="plain" onClick={flow.recordAgain}>
            {copy.recording.again}
          </button>
        </>
      )}
    </div>
  )
}

function lookOf(recorder: RecorderState, isPlaying: boolean, flow: TalkProps['flow'], copy: Said) {
  if (recorder.is === 'recording') {
    return { step: 'stop', icon: 'stop', label: copy.recording.stop, press: () => void flow.stop() } as const
  }
  if (recorder.is !== 'recorded') {
    return { step: 'record', icon: 'microphone', label: copy.recording.start, press: () => void flow.record() } as const
  }
  return isPlaying
    ? ({ step: 'play-back', icon: 'stop', label: copy.recording.stopPlaying, press: flow.quiet } as const)
    : ({ step: 'play-back', icon: 'play', label: copy.recording.play, press: flow.playBack } as const)
}

function titleOf({ is }: RecorderState, idle: string, copy: Said): string {
  const { asking, listening, recorded } = copy.recording
  return { empty: idle, no_microphone: idle, asking, recording: listening, recorded }[is]
}

function noteOf(recorder: RecorderState, limit: string, copy: Said): string {
  switch (recorder.is) {
    case 'empty':
      return recorder.tooShort ? copy.recording.tooShort : limit
    case 'recording':
      return copy.recording.listeningNote
    case 'no_microphone':
      return copy.recording.noMicrophone
    case 'asking':
    case 'recorded':
      return ''
  }
}

const clock = (seconds: number) => `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`
