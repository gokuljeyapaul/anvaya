import type { Circle, NewsItem, PersonId } from '@anvaya/shared'
import { nameIn, useHome, useLettersOut } from '../../../web/src/flows'
import type { Home } from '../../../web/src/flows'
import { useWords } from '../copy'
import type { Said } from '../copy'
import { onDay } from '../dates'
import { Face, initialOf } from '../parts/face'
import { NotNow, Page } from '../parts/page'
import { StartCircle } from '../parts/start-circle'
import { inOrder, onRing, placeOn } from '../ring'
import { Link } from '../router'

export function HomeScreen() {
  const copy = useWords()
  const [state, flow] = useHome()
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { me, circles, news } = state.data
  const first = news.find(({ kind }) => kind === 'story') ?? news.find(({ kind }) => kind === 'question')
  const others = news.filter((one) => one !== first)

  return (
    <Page title={copy.home.hello({ name: me.name })} corner={<ToMe name={me.name} />} bar>
      {circles.length === 0 && <StartCircle done={() => void flow.open()} />}
      {first && <First news={first} />}
      {!first && circles.length > 0 && <NothingNew circles={circles} />}
      {circles.length > 0 && <Ring {...state.data} />}
      <Envelopes envelopes={state.data.envelopes} circles={circles} />
      {circles.length > 0 && <ToLetters />}
      {others.length > 0 && (
        <section className="col">
          <h2>{copy.home.alsoNew}</h2>
          <ul className="col">
            {others.map((one) => (
              <li key={one.turnId}>
                <Link to={addressOf(one)} className="card" data-step={STEPS[one.kind]}>
                  <span className="row">
                    <Face name={one.from.name ?? '?'} size="small-face" />
                    <b className="grow">{newsOf(one, copy)}</b>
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
  const copy = useWords()
  const [state] = useLettersOut()
  if (state.show !== 'ready' || state.data.letters.length === 0) return null
  return (
    <Link to="/letters" className="plain" data-step="letters.open">
      {copy.letters.open}
    </Link>
  )
}

function ToMe({ name }: { name: string }) {
  const copy = useWords()
  return (
    <Link to="/me" aria-label={copy.me.open} data-step="me.open">
      <Face name={name} />
    </Link>
  )
}

/** Only who it is from, and when. What is in it stays a surprise. */
function Envelopes({ envelopes, circles }: Pick<Home, 'envelopes' | 'circles'>) {
  const copy = useWords()
  if (envelopes.length === 0) return null
  const members = circles.flatMap((circle) => circle.members)
  return (
    <section className="col">
      <h2>{copy.envelopes.title}</h2>
      <ul className="col">
        {envelopes.map(({ id, from, landsOn, forChild }) => (
          <li key={id} className="card outlined" data-step="home.envelope">
            <b>{copy.envelopes.from({ name: nameIn(members, from) ?? copy.somebody })}</b>
            <span className="small soft">
              {copy.envelopes.lands({ day: onDay(landsOn) })}
              {forChild && ` · ${copy.forChild({ name: forChild.name })}`}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

const STEPS = { story: 'home.new-answer', question: 'home.new-question', reply: undefined }

const newsOf = ({ kind, sideOf, from }: NewsItem, copy: Said) =>
  (sideOf ? copy.gathering.side : copy.home.news[kind])({ name: from.name ?? copy.somebody })

/** A question is answered where it is heard. Whoever wasn't asked just sees it there. */
const addressOf = ({ kind, threadId }: NewsItem) => `/threads/${threadId}${kind === 'question' ? '/tell' : ''}`

function First({ news }: { news: NewsItem }) {
  const copy = useWords()
  const name = news.from.name ?? copy.somebody
  const isQuestion = news.kind === 'question'
  return (
    <Link to={addressOf(news)} className="card strong" data-step={STEPS[news.kind]}>
      <span className="small">
        {news.circleName}
        {news.forChild && ` · ${copy.forChild({ name: news.forChild.name })}`}
      </span>
      <h2>{news.kind === 'story' && !news.sideOf ? copy.home.answered({ name }) : newsOf(news, copy)}</h2>
      <span>{isQuestion ? copy.home.hearQuestion : copy.home.listen}</span>
    </Link>
  )
}

function NothingNew({ circles }: { circles: Circle[] }) {
  const copy = useWords()
  const [alone] = circles.every(({ members }) => members.length === 1) ? circles : []
  if (alone) {
    return (
      <div className="card">
        <p>{copy.start.onlyYou({ circle: alone.name })}</p>
        <Link to={`/circles/${alone.id}/invite`} className="big" data-step="invite.open">
          {copy.invite.open}
        </Link>
      </div>
    )
  }
  return (
    <div>
      <p>{copy.home.nothingNew}</p>
      <p className="soft">{copy.home.askIdea}</p>
    </div>
  )
}

function Ring({ me, circles, news }: Home) {
  const copy = useWords()
  const { shown, more } = onRing(circles, news)
  const total = shown.length + (more > 0 ? 1 : 0)
  return (
    <nav className="orbit" aria-label={copy.circles.title}>
      <span className="planet" style={{ left: '50%', top: '47%' }}>
        <span className="ball you" aria-hidden="true">
          {initialOf(me.name)}
        </span>
        <span className="name">{copy.home.you}</span>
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
          <span className="name">{copy.home.all({ count: circles.length })}</span>
        </Link>
      )}
    </nav>
  )
}

function Ball({ circle, me, hasNews }: { circle: Circle; me: PersonId; hasNews: boolean }) {
  const copy = useWords()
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
          <span className="unseen">{copy.home.hasNews}</span>
        </i>
      )}
    </span>
  )
}

const NEEDS = 'Keeping circles in a fixed place at home (pinning), and when something last happened in each circle'

export function CirclesScreen() {
  const copy = useWords()
  const [state, flow] = useHome()
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { me, circles, news } = state.data
  return (
    <Page title={copy.circles.title} back="/" bar>
      {circles.length === 0 ? (
        <p className="soft">{copy.home.noCircles}</p>
      ) : (
        <p className="small soft" data-needs-backend={NEEDS}>
          {copy.circles.order}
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
                    {copy.circles.people({ count: circle.members.length })}
                    {hasNews && ` · ${copy.circles.new}`}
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
