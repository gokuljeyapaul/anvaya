import type { Member } from '@anvaya/shared'
import { nameIn, useLettersOut } from '../../../web/src/flows'
import type { LetterOut } from '../../../web/src/flows'
import { useWords } from '../copy'
import { onDay } from '../dates'
import { CheckNote } from '../parts/check-note'
import { NotNow, Page } from '../parts/page'
import { Link } from '../router'

/** What somebody sent that hasn't arrived everywhere. */
export function LettersScreen() {
  const copy = useWords()
  const [state, flow] = useLettersOut()
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { letters, members } = state.data
  return (
    <Page title={copy.letters.title} back="/" bar>
      <p className="soft">{letters.length === 0 ? copy.letters.none : copy.letters.text}</p>
      <ul className="col">
        {letters.map((one) => (
          <OnItsWay key={one.letter.id} out={one} members={members} />
        ))}
      </ul>
    </Page>
  )
}

function OnItsWay({ out: { letter, travelsTo }, members }: { out: LetterOut; members: Member[] }) {
  const copy = useWords()
  return (
    <li className="col">
      <Link to={`/letters/${letter.id}`} className="card" data-step="letters.letter">
        <span className="quote short">{letter.text ?? copy.letters.noWords}</span>
        {travelsTo.map(({ person, status, landsOn }) => (
          <span key={person.personId} className="small soft">
            {copy.mine.status[status]({ name: nameIn(members, person) ?? copy.somebody, day: onDay(landsOn) })}
          </span>
        ))}
      </Link>
      <CheckNote check={letter.check} forChild={letter.forChild !== undefined} />
    </li>
  )
}
