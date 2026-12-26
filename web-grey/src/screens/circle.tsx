import type { Circle, CircleId, PersonId, ThreadCard } from '@anvaya/shared'
import { nameIn, useCircle } from '../../../web/src/flows'
import { en } from '../copy/en'
import { CheckNote } from '../parts/check-note'
import { Face } from '../parts/face'
import { NotNow, Page } from '../parts/page'
import { Link } from '../router'

export function CircleScreen({ circleId }: { circleId: CircleId }) {
  const [state, flow] = useCircle(circleId)
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { me, circle, questions } = state.data
  // Only for comfort. The backend decides who may.
  const mayInvite = circle.members.some(({ id, role }) => id === me.id && role === 'core')
  return (
    <Page title={circle.name} back="/" bar>
      <CheckNote check={circle.check} words={en.check} />
      <section className="col">
        <h2>{en.circle.people}</h2>
        <ul className="people">
          {circle.members.map(({ id, name, callName, joined }) => (
            <li key={id}>
              <Face name={callName ?? name} size="large" />
              <b>{callName ?? name}</b>
              <span className="soft">{id === me.id ? en.circle.you : !joined && en.circle.notJoined}</span>
            </li>
          ))}
        </ul>
        {circle.members.length > 1 && (
          <Link to={`/ask?circle=${circleId}`} className="big">
            {en.circle.ask}
          </Link>
        )}
        {mayInvite && (
          <Link to={`/circles/${circleId}/invite`} className="big quiet" data-step="invite.open">
            {en.invite.open}
          </Link>
        )}
      </section>
      <section className="col">
        <h2>{en.circle.questions}</h2>
        {questions.length === 0 && <p className="soft">{en.circle.none}</p>}
        <ul className="col">
          {questions.map((question) => (
            <li key={question.id}>
              <Question question={question} circle={circle} me={me.id} />
            </li>
          ))}
        </ul>
      </section>
    </Page>
  )
}

function Question({ question, circle: { members }, me }: { question: ThreadCard; circle: Circle; me: PersonId }) {
  const from = question.askedBy.personId === me ? null : (nameIn(members, question.askedBy) ?? en.somebody)
  const to = nameIn(members, question.teller) ?? en.somebody
  return (
    <Link to={`/threads/${question.id}`} className="card">
      <span className="small soft">
        {en.circle.asks(from, to)}
        {question.forChild && ` · ${en.forChild(question.forChild.name)}`}
      </span>
      {question.title && <b>{question.title}</b>}
      <span className="quote">{question.readAloud?.text ?? question.question ?? en.circle.spoken}</span>
      <span className="small soft">{question.waiting ? en.circle.waiting(to) : en.circle.answered}</span>
    </Link>
  )
}
