import type { Circle, NewsItem, PersonId } from '@anvaya/shared'
import { useHome } from '../../../web/src/flows'
import type { Home } from '../../../web/src/flows'
import { en } from '../copy/en'
import { Face, initialOf } from '../parts/face'
import { NotNow, Page } from '../parts/page'
import { inOrder, onRing, placeOn } from '../ring'
import { Link } from '../router'

export function HomeScreen() {
  const [state, flow] = useHome()
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { me, circles, news } = state.data
  const answer = news.find(({ kind }) => kind === 'story')
  const others = news.filter((one) => one !== answer)

  return (
    <Page title={en.home.hello(me.name)} bar>
      {answer ? <NewAnswer news={answer} /> : <NothingNew canAsk={circles.length > 0} />}
      {circles.length > 0 && <Ring {...state.data} />}
      {others.length > 0 && (
        <section className="col">
          <h2>{en.home.alsoNew}</h2>
          <ul className="col">
            {others.map((one) => (
              <li key={one.turnId}>
                <Link to={`/threads/${one.threadId}`} className="card">
                  <span className="row">
                    <Face name={one.from.name ?? '?'} size="small-face" />
                    <b className="grow">{en.home.news[one.kind](one.from.name ?? en.somebody)}</b>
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

function NewAnswer({ news }: { news: NewsItem }) {
  return (
    <Link to={`/threads/${news.threadId}`} className="card strong" data-step="home.new-answer">
      <span className="small">{news.circleName}</span>
      <h2>{en.home.answered(news.from.name ?? en.somebody)}</h2>
      <span>{en.home.listen}</span>
    </Link>
  )
}

function NothingNew({ canAsk }: { canAsk: boolean }) {
  if (!canAsk) return <p className="soft">{en.home.noCircles}</p>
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
        <Link key={circle.id} to={`/circles/${circle.id}`} className="planet" style={placeOn(n, total)}>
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
