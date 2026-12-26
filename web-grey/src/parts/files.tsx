import type { Media } from '@anvaya/shared'
import { useFile } from '../../../web/src/flows'
import type { useSounds } from '../../../web/src/flows'
import { en } from '../copy/en'
import { PlayButton, SoundTrouble } from './sound'

export type Sounds = ReturnType<typeof useSounds>

/** Voices, pictures, films and pages, in the order they were chosen. `sounds` is one for the whole page. */
export function Files({ media, sounds }: { media: Media[]; sounds: Sounds }) {
  return media.map((file) =>
    file.kind === 'voice' ? <Voice key={file.id} file={file} sounds={sounds} /> : <Seen key={file.id} file={file} />,
  )
}

function Voice({ file: { id }, sounds: [sound, flow] }: { file: Media; sounds: Sounds }) {
  return (
    <div className="card">
      <div className="row">
        <PlayButton
          sound={sound}
          what={id}
          label={en.thing.play}
          play={() => void flow.play(id)}
          stop={flow.quiet}
          step="thing.play"
        />
        <b>{en.thing.media.voice(1)}</b>
      </div>
      <SoundTrouble sound={sound} what={id} />
    </div>
  )
}

function Seen({ file: { id, kind } }: { file: Media }) {
  const [state, flow] = useFile(id)
  if (state.is !== 'ready') {
    const mayTry = state.is === 'offline' || state.is === 'failed'
    return (
      <div className="tile">
        <p role="status">{en.thing.file[state.is]}</p>
        {mayTry && (
          <button className="plain" onClick={() => void flow.open()}>
            {en.tryAgain}
          </button>
        )}
      </div>
    )
  }
  const label = en.thing.media[kind](1)
  const shared = { src: state.url, onError: () => void flow.broken(), className: 'seen' }
  return kind === 'video' ? (
    <video {...shared} controls playsInline preload="metadata" aria-label={label} data-step="thing.file" />
  ) : (
    <img {...shared} alt={label} data-step="thing.file" />
  )
}
