import type { Member } from '@anvaya/shared'
import { nameIn, useLettersOut } from '../../../web/src/flows'
import type { LetterOut } from '../../../web/src/flows'
import { useWords } from '../copy'
import { onDay } from '../../../web-grey/src/dates'
import { CheckNote } from '../parts/check-note'
import { NeedHelp } from '../parts/help'
import { Phase } from '../parts/lit'
import { NotNow, Page } from '../parts/page'
import { figureFrom } from '../puppets/who'
import { Link } from '../../../web-grey/src/router'

/** What somebody sent that hasn't arrived everywhere. */
export function LettersScreen() {
  const copy = useWords()
  const [state, flow] = useLettersOut()
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { letters, members } = state.data
  const toWhom = [
    ...new Map(letters.flatMap(({ travelsTo }) => travelsTo).map(({ person }) => [person.personId, person])).values(),
  ]
  return (
    <Page
      title={copy.letters.title}
      back="/"
      family={toWhom.map((person) => figureFrom(members, person))}
      scene={<p>{letters.length === 0 ? copy.letters.none : copy.letters.text}</p>}
    >
      <ul className="lines">
        {letters.map((one) => (
          <OnItsWay key={one.letter.id} out={one} members={members} />
        ))}
      </ul>
      <NeedHelp />
    </Page>
  )
}

function OnItsWay({ out: { letter, travelsTo }, members }: { out: LetterOut; members: Member[] }) {
  const copy = useWords()
  return (
    <li className="row on-its-way">
      <Phase is="half" />
      <div className="grow">
        <Link to={`/letters/${letter.id}`} className="stack tight" data-step="letters.letter">
          <span className="large short">{letter.text ?? copy.letters.noWords}</span>
          {travelsTo.map(({ person, status, landsOn }) => (
            <span key={person.personId} className="small soft">
              {copy.mine.status[status]({ name: nameIn(members, person) ?? copy.somebody, day: onDay(landsOn) })}
            </span>
          ))}
        </Link>
        <CheckNote check={letter.check} forChild={letter.forChild !== undefined} />
      </div>
    </li>
  )
}
