import type { Member } from '@anvaya/shared'
import { nameIn, useLettersOut } from '../../../web/src/flows'
import type { LetterOut } from '../../../web/src/flows'
import { en } from '../copy/en'
import { onDay } from '../dates'
import { CheckNote } from '../parts/check-note'
import { NotNow, Page } from '../parts/page'
import { Link } from '../router'

/** What somebody sent that hasn't arrived everywhere. */
export function LettersScreen() {
  const [state, flow] = useLettersOut()
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { letters, members } = state.data
  return (
    <Page title={en.letters.title} back="/" bar>
      <p className="soft">{letters.length === 0 ? en.letters.none : en.letters.text}</p>
      <ul className="col">
        {letters.map((one) => (
          <OnItsWay key={one.letter.id} out={one} members={members} />
        ))}
      </ul>
    </Page>
  )
}

function OnItsWay({ out: { letter, travelsTo }, members }: { out: LetterOut; members: Member[] }) {
  return (
    <li className="col">
      <Link to={`/letters/${letter.id}`} className="card" data-step="letters.letter">
        <span className="quote short">{letter.text ?? en.letters.noWords}</span>
        {travelsTo.map(({ person, status, landsOn }) => (
          <span key={person.personId} className="small soft">
            <b>{nameIn(members, person) ?? en.somebody}</b> {en.mine.status[status](onDay(landsOn))}
          </span>
        ))}
      </Link>
      <CheckNote check={letter.check} words={en.check} forChild={letter.forChild !== undefined} />
    </li>
  )
}
