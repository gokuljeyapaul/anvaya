import type { CircleId } from '@anvaya/shared'
import { nameIn, useAloud } from '../../../web/src/flows'
import type { AloudPage } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { ChooseTale } from '../parts/choose-tale'
import { Face } from '../parts/face'
import { ReadAloud } from '../parts/read-aloud'
import { NotNow, Page } from '../parts/page'
import { Link } from '../router'

export type AloudFlow = ReturnType<typeof useAloud>[1]
export interface AloudProps {
  page: AloudPage
  flow: AloudFlow
}

/** Tales that AI reads for a circle, in a voice that somebody lent or in the standard one. */
export function AloudScreen({ circleId }: { circleId: CircleId }) {
  const [{ words: copy, langs }] = useLanguage()
  const [state, flow] = useAloud(circleId)
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const page = state.data
  const { doing, readings } = page
  return (
    <Page title={copy.aloud.title} back={`/circles/${circleId}`} bar>
      <p className="soft">{copy.aloud.text}</p>
      <IsItThem page={page} flow={flow} />
      <Voices page={page} />
      <ChooseTale page={page} flow={flow} />
      <p role="alert">{doing.is === 'refused' && copy.aloud.trouble[doing.why]}</p>
      {doing.is === 'asked' && doing.inStandard && (
        <p role="status" className="card" lang={langs.aloud.inStandard}>
          {copy.aloud.inStandard}
        </p>
      )}
      <section className="col">
        <h2>{copy.aloud.readings}</h2>
        {readings.length === 0 && <p className="soft">{copy.aloud.none}</p>}
        <ul className="col">
          {readings.map((item) => (
            <ReadAloud key={item.reading.id} item={item} page={page} flow={flow} />
          ))}
        </ul>
      </section>
    </Page>
  )
}

/** Before anything of theirs could be offered. It never says that there is something. */
function IsItThem({ page: { toConfirm, doing }, flow }: AloudProps) {
  const [{ words: copy, langs }] = useLanguage()
  const words = copy.aloud.confirm
  return toConfirm.map(({ id, name: own, callName }) => {
    const name = callName ?? own
    return (
      <section key={id} className="card" lang={langs.aloud.confirm.title}>
        <h2>{words.title({ name })}</h2>
        <p>{words.text({ name })}</p>
        <button
          className="big"
          disabled={doing.is === 'working'}
          onClick={() => void flow.isThem(id, true)}
          data-step="aloud.is-them"
        >
          {words.yes({ name })}
        </button>
        <button
          className="plain"
          disabled={doing.is === 'working'}
          onClick={() => void flow.isThem(id, false)}
          data-step="aloud.not-them"
        >
          {words.no({ name })}
        </button>
      </section>
    )
  })
}

function Voices({ page: { voices, circle, me } }: Pick<AloudProps, 'page'>) {
  const copy = useWords()
  const isMine = voices.some(({ personId }) => personId === me.id)
  return (
    <section className="col">
      <h2>{copy.aloud.voices}</h2>
      {voices.length === 0 && <p className="soft">{copy.aloud.noVoices}</p>}
      <ul className="people">
        {voices.map((one) => {
          const name = one.personId === me.id ? copy.aloud.you : (nameIn(circle.members, one) ?? copy.somebody)
          return (
            <li key={one.personId} data-step="aloud.lent">
              <Face name={name} size="large" />
              <b>{name}</b>
            </li>
          )
        })}
      </ul>
      {!isMine && (
        <Link to="/me/voice" className="big quiet">
          {copy.lend.open}
        </Link>
      )}
    </section>
  )
}
