import type { PlayerState, RecorderState } from '../../../web/src/flows'
import { en } from '../copy/en'
import { Icon } from './icons'
import { isOn, SoundTrouble } from './sound'

interface TalkProps {
  recorder: RecorderState
  sound: PlayerState
  secondsAllowed: number
  /** Which flow this is part of. It begins the names of the steps. */
  part: 'ask' | 'answer' | 'post' | 'side'
  /** What it says before they press. */
  idle?: string
  flow: {
    record: () => Promise<void>
    stop: () => Promise<void>
    playBack: () => void
    quiet: () => void
    recordAgain: () => void
  }
}

/** The one big button: press to talk, press to stop, press to hear it. */
export function Talk({ recorder, sound, secondsAllowed, part, idle = en.recording.idle, flow }: TalkProps) {
  const looks = lookOf(recorder, isOn(sound, 'mine'), flow)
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
          <span className="small soft"> · {en.recording.left(clock(recorder.secondsLeft))}</span>
        </p>
      )}
      <div role="status">
        <b>{titleOf(recorder, idle)}</b>
        <p className="small soft">{noteOf(recorder, secondsAllowed)}</p>
      </div>
      {recorder.is === 'recorded' && (
        <>
          <SoundTrouble sound={sound} what="mine" />
          <button className="plain" onClick={flow.recordAgain}>
            {en.recording.again}
          </button>
        </>
      )}
    </div>
  )
}

function lookOf(recorder: RecorderState, isPlaying: boolean, flow: TalkProps['flow']) {
  if (recorder.is === 'recording') {
    return { step: 'stop', icon: 'stop', label: en.recording.stop, press: () => void flow.stop() } as const
  }
  if (recorder.is !== 'recorded') {
    return { step: 'record', icon: 'microphone', label: en.recording.start, press: () => void flow.record() } as const
  }
  return isPlaying
    ? ({ step: 'play-back', icon: 'stop', label: en.recording.stopPlaying, press: flow.quiet } as const)
    : ({ step: 'play-back', icon: 'play', label: en.recording.play, press: flow.playBack } as const)
}

function titleOf({ is }: RecorderState, idle: string): string {
  const { asking, listening, recorded } = en.recording
  return { empty: idle, no_microphone: idle, asking, recording: listening, recorded }[is]
}

function noteOf(recorder: RecorderState, secondsAllowed: number): string {
  switch (recorder.is) {
    case 'empty':
      return recorder.tooShort ? en.recording.tooShort : en.recording.upTo(Math.round(secondsAllowed / 60))
    case 'recording':
      return en.recording.listeningNote
    case 'no_microphone':
      return en.recording.noMicrophone
    case 'asking':
    case 'recorded':
      return ''
  }
}

const clock = (seconds: number) => `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`
