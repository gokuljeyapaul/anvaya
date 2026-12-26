import type { Reading } from '@anvaya/shared'
import { nameIn } from '../../../web/src/flows'
import type { AloudItem } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import type { Said } from '../copy'
import { languagesIn } from '../../../web-grey/src/languages'
import type { AloudProps } from '../screens/aloud'
import { PlayButton, SoundTrouble } from './sound'

const titleOf = ({ what }: Reading, { aloud }: Said) =>
  what.kind === 'story' ? aloud.story : (what.title ?? aloud.noTitle)

/** One reading. Who made it stands in it all the time, also while it plays. */
export function ReadAloud({ item, page, flow }: AloudProps & { item: AloudItem }) {
  const [{ words: copy, tag }] = useLanguage()
  const { reading, mayDelete } = item
  const { id, status, language } = reading
  const title = titleOf(reading, copy)
  const isTitled = reading.what.kind === 'tale' && reading.what.title !== undefined
  return (
    <li className="item" data-step="aloud.reading">
      <div className="row">
        {status === 'ready' && (
          <PlayButton
            sound={page.sound}
            what={id}
            label={copy.aloud.play({ title })}
            play={() => void flow.play(id)}
            stop={flow.quiet}
            step="aloud.play"
          />
        )}
        <div className="grow">
          <b className="sign" lang={isTitled ? language : undefined}>
            {title}
          </b>
          <p className="small soft">{languagesIn(tag).find(({ value }) => value === language)?.name}</p>
        </div>
      </div>
      <MadeBy reading={reading} page={page} />
      {status !== 'ready' && <p role="status">{copy.aloud.status[status]}</p>}
      <SoundTrouble sound={page.sound} what={id} />
      {mayDelete && (
        <button
          className="word"
          disabled={page.doing.is === 'working'}
          onClick={() => void flow.remove(id)}
          data-step="aloud.delete"
        >
          {copy.aloud.delete}
        </button>
      )}
    </li>
  )
}

function MadeBy({ reading: { voice }, page: { circle, me } }: { reading: Reading } & Pick<AloudProps, 'page'>) {
  const [{ words: copy, langs }] = useLanguage()
  const { copied, yours, standard } = copy.aloud.made
  const isMine = voice.kind === 'copied' && voice.person.personId === me.id
  const said =
    voice.kind === 'standard' ? standard : copied({ name: nameIn(circle.members, voice.person) ?? copy.somebody })
  return (
    <p className="made-by" lang={langs.aloud.made.standard} data-step="aloud.made-voice">
      {isMine ? yours : said}
    </p>
  )
}
