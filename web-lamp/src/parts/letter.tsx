import type { Letter } from '@anvaya/shared'
import { canTakeBack, nameIn } from '../../../web/src/flows'
import type { ThingPage, useThing } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { onDay } from '../../../web-grey/src/dates'
import { Opens } from './calm'
import { TakeAway, Trouble } from './mine'

interface Props {
  letter: Letter
  page: ThingPage
  flow: ReturnType<typeof useThing>[1]
}

/** Whom it has reached, reading it in one's own language, and taking it back or away. */
export function AboutLetter({ letter, page, flow }: Props) {
  const copy = useWords()
  const isMine = letter.from.personId === page.me.id
  return (
    <>
      {letter.deliveries && (
        <ul className="stack tight">
          {letter.deliveries.map(({ person, status, landsOn }) => (
            <li key={person.personId} data-step="thing.delivery">
              {copy.mine.status[status]({ name: nameIn(page.members, person) ?? copy.somebody, day: onDay(landsOn) })}
            </li>
          ))}
        </ul>
      )}
      {!isMine && letter.text !== null && <Translation page={page} flow={flow} />}
      <Trouble page={page} flow={flow} />
      {letter.opensAt === undefined ? (
        <TakeAway how={canTakeBack(letter) ? 'takeBack' : 'remove'} page={page} flow={flow} />
      ) : (
        <Opens at={letter.opensAt} isStopping={page.doing.is === 'working'} stop={() => void flow.takeAway()} />
      )}
    </>
  )
}

function Translation({ page: { translation }, flow }: Omit<Props, 'letter'>) {
  const [{ words: copy, langs }] = useLanguage()
  if (translation.is === 'ready') {
    return (
      <section className="stack side-of">
        <p className="large written">{translation.text}</p>
        <p className="small soft">{copy.mine.translated}</p>
      </section>
    )
  }
  const mayAsk = translation.is === 'none' || translation.is === 'offline' || translation.is === 'failed'
  return (
    <>
      {translation.is !== 'none' && (
        <p role="status" lang={langs.mine.translation[translation.is]}>
          {copy.mine.translation[translation.is]}
        </p>
      )}
      {mayAsk && (
        <button className="press other" onClick={() => void flow.translate()} data-step="thing.translate">
          {copy.mine.translate}
        </button>
      )}
    </>
  )
}
