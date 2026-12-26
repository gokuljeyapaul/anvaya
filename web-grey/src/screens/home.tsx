import type { Circle, NewsItem, PersonId } from '@anvaya/shared'
import { nameIn, useHome, useLettersOut } from '../../../web/src/flows'
import type { Home } from '../../../web/src/flows'
import { en } from '../copy/en'
import { onDay } from '../dates'
import { Face, initialOf } from '../parts/face'
import { NotNow, Page } from '../parts/page'
import { StartCircle } from '../parts/start-circle'
import { inOrder, onRing, placeOn } from '../ring'
import { Link } from '../router'

export function HomeScreen() {
  const [state, flow] = useHome()
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { me, circles, news } = state.data
  const first = news.find(({ kind }) => kind === 'story') ?? news.find(({ kind }) => kind === 'question')
  const others = news.filter((one) => one !== first)

  return (
    <Page title={en.home.hello(me.name)} corner={<ToMe name={me.name} />} bar>
      {circles.length === 0 && <StartCircle done={() => void flow.open()} />}
      {first && <First news={first} />}
      {!first && circles.length > 0 && <NothingNew circles={circles} />}
      {circles.length > 0 && <Ring {...state.data} />}
      <Envelopes envelopes={state.data.envelopes} circles={circles} />
      {circles.length > 0 && <ToLetters />}
      {others.length > 0 && (
        <section className="col">
          <h2>{en.home.alsoNew}</h2>
          <ul className="col">
            {others.map((one) => (
              <li key={one.turnId}>
                <Link to={addressOf(one)} className="card" data-step={STEPS[one.kind]}>
                  <span className="row">
                    <Face name={one.from.name ?? '?'} size="small-face" />
                    <b className="grow">{newsOf(one)}</b>
                  </span>
                  <span className="small soft">{one.circleName}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Page>
  )
}

/** Only while there is one, or it would lead to an empty page. */
function ToLetters() {
  const [state] = useLettersOut()
  if (state.show !== 'ready' || state.data.letters.length === 0) return null
  return (
    <Link to="/letters" className="plain" data-step="letters.open">
      {en.letters.open}
    </Link>
  )
}

const ToMe = ({ name }: { name: string }) => (
  <Link to="/me" aria-label={en.me.open} data-step="me.open">
    <Face name={name} />
  </Link>
)

/** Only who it is from, and when. What is in it stays a surprise. */
function Envelopes({ envelopes, circles }: Pick<Home, 'envelopes' | 'circles'>) {
  if (envelopes.length === 0) return null
  const members = circles.flatMap((circle) => circle.members)
  return (
    <section className="col">
      <h2>{en.envelopes.title}</h2>
      <ul className="col">
        {envelopes.map(({ id, from, landsOn, forChild }) => (
          <li key={id} className="card outlined" data-step="home.envelope">
            <b>{en.envelopes.from(nameIn(members, from) ?? en.somebody)}</b>
            <span className="small soft">
              {en.envelopes.lands(onDay(landsOn))}
              {forChild && ` · ${en.forChild(forChild.name)}`}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

const STEPS = { story: 'home.new-answer', question: 'home.new-question', reply: undefined }

const newsOf = ({ kind, sideOf, from }: NewsItem) =>
  (sideOf ? en.gathering.side : en.home.news[kind])(from.name ?? en.somebody)

/** A question is answered where it is heard. Whoever wasn't asked just sees it there. */
const addressOf = ({ kind, threadId }: NewsItem) => `/threads/${threadId}${kind === 'question' ? '/tell' : ''}`

function First({ news }: { news: NewsItem }) {
  const name = news.from.name ?? en.somebody
  const isQuestion = news.kind === 'question'
  return (
    <Link to={addressOf(news)} className="card strong" data-step={STEPS[news.kind]}>
      <span className="small">
        {news.circleName}
        {news.forChild && ` · ${en.forChild(news.forChild.name)}`}
      </span>
      <h2>{news.kind === 'story' && !news.sideOf ? en.home.answered(name) : newsOf(news)}</h2>
      <span>{isQuestion ? en.home.hearQuestion : en.home.listen}</span>
    </Link>
  )
}

function NothingNew({ circles }: { circles: Circle[] }) {
  const [alone] = circles.every(({ members }) => members.length === 1) ? circles : []
  if (alone) {
    return (
      <div className="card">
        <p>{en.start.onlyYou(alone.name)}</p>
        <Link to={`/circles/${alone.id}/invite`} className="big" data-step="invite.open">
          {en.invite.open}
        </Link>
      </div>
    )
  }
  return (
    <div>
      <p>{en.home.nothingNew}</p>
      <p className="soft">{en.home.askIdea}</p>
    </div>
  )
}

function Ring({ me, circles, news }: Home) {
  const { shown, more } = onRing(circles, news)
  const total = shown.length + (more > 0 ? 1 : 0)
  return (
    <nav className="orbit" aria-label={en.circles.title}>
      <span className="planet" style={{ left: '50%', top: '47%' }}>
        <span className="ball you" aria-hidden="true">
          {initialOf(me.name)}
        </span>
        <span className="name">{en.home.you}</span>
      </span>
      {shown.map((circle, n) => (
        <Link
          key={circle.id}
          to={`/circles/${circle.id}`}
          className="planet"
          style={placeOn(n, total)}
          data-step="circle.open"
        >
          <Ball circle={circle} me={me.id} hasNews={news.some(({ circleId }) => circleId === circle.id)} />
          <span className="name">{circle.name}</span>
        </Link>
      ))}
      {more > 0 && (
        <Link to="/circles" className="planet" style={placeOn(total - 1, total)}>
          <span className="ball" aria-hidden="true">
            +{more}
          </span>
          <span className="name">{en.home.all(circles.length)}</span>
        </Link>
      )}
    </nav>
  )
}

function Ball({ circle, me, hasNews }: { circle: Circle; me: PersonId; hasNews: boolean }) {
  const others = circle.members.filter(({ id }) => id !== me)
  return (
    <span className="ball">
      {(others.length > 0 ? others : circle.members).slice(0, 3).map(({ id, name, callName }) => (
        <span key={id} aria-hidden="true">
          {initialOf(callName ?? name)}
        </span>
      ))}
      {hasNews && (
        <i className="dot">
          <span className="unseen">{en.home.hasNews}</span>
        </i>
      )}
    </span>
  )
}

export function CirclesScreen() {
  const [state, flow] = useHome()
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { me, circles, news } = state.data
  return (
    <Page title={en.circles.title} back="/" bar>
      {circles.length === 0 ? (
        <p className="soft">{en.home.noCircles}</p>
      ) : (
        <p className="small soft" data-needs-backend={en.circles.needsPins}>
          {en.circles.order}
        </p>
      )}
      <ul className="lines">
        {inOrder(circles, news).map((circle) => {
          const hasNews = news.some(({ circleId }) => circleId === circle.id)
          return (
            <li key={circle.id}>
              <Link to={`/circles/${circle.id}`} className="row">
                <Ball circle={circle} me={me.id} hasNews={false} />
                <span className="grow">
                  <b>{circle.name}</b>
                  <br />
                  <span className="small soft">
                    {en.circles.people(circle.members.length)}
                    {hasNews && ` · ${en.circles.new}`}
                  </span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </Page>
  )
}
