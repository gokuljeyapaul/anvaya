import type { Circle, Named, NewsItem } from '@anvaya/shared'
import { nameIn, useHome, useLettersOut } from '../../../web/src/flows'
import type { Home } from '../../../web/src/flows'
import { onDay } from '../../../web-grey/src/dates'
import { onRing } from '../../../web-grey/src/ring'
import { Link } from '../../../web-grey/src/router'
import { useWords } from '../copy'
import type { Said } from '../copy'
import { NeedHelp } from '../parts/help'
import { Icon } from '../parts/icons'
import { Lit, Phase, Stars } from '../parts/lit'
import { NotNow, Page, Top, useTitle } from '../parts/page'
import { OpenedAgain } from '../parts/opened-again'
import { ParentRequests } from '../parts/parent-requests'
import { StartCircle } from '../parts/start-circle'
import { CAST } from '../puppets/cast'
import type { Figure } from '../puppets/cast'
import { OnStage, Puppet } from '../puppets/puppet'
import { figureFrom, figureOf } from '../puppets/who'
import { FirstScreen } from './first'

export function HomeScreen() {
  const [state, flow] = useHome()
  const again = () => void flow.open()
  if (state.show === 'signed_out') return <FirstScreen done={again} />
  if (state.show !== 'ready') return <NotNow show={state.show} again={again} />
  const { circles, news, envelopes, parentRequests } = state.data
  const isEmpty = [circles, news, envelopes, parentRequests].every(({ length }) => length === 0)
  return isEmpty ? <Beginning home={state.data} again={again} /> : <Landscape home={state.data} again={again} />
}

/** For somebody who has just come, and belongs nowhere yet. */
function Beginning({ home, again }: { home: Home; again: () => void }) {
  const copy = useWords()
  const { me } = home
  return (
    <Page
      title={copy.home.hello({ name: me.name })}
      who={figureOf({ id: me.id, callName: null })}
      corner={<ToMe home={home} />}
      foot={<Ask />}
    >
      <OpenedAgain at={me.openedAgainAt} />
      <StartCircle done={again} />
      <NeedHelp />
    </Page>
  )
}

/** One thing on the stage, and behind it the hills with everybody. */
function Landscape({ home, again }: { home: Home; again: () => void }) {
  const copy = useWords()
  const { me, circles, news } = home
  const hello = copy.home.hello({ name: me.name })
  const top = useTitle(hello)
  const first = news.find(({ kind }) => kind === 'story') ?? news.find(({ kind }) => kind === 'question')
  const others = news.filter((one) => one !== first)
  const members = circles.flatMap((circle) => circle.members)
  const figureFor = (who: Named) => figureFrom(members, who)
  return (
    <main className="page night landscape">
      <div className="first-look">
        <header className="sky low">
          <Top corner={<ToMe home={home} />} />
          <h1 ref={top} tabIndex={-1}>
            {hello}
          </h1>
        </header>
        {me.openedAgainAt && (
          <div className="on-paper">
            <OpenedAgain at={me.openedAgainAt} />
          </div>
        )}
        {circles.length === 0 && (
          <div className="on-paper">
            <StartCircle done={again} />
          </div>
        )}
        {first && <OnTheStage news={first} figure={figureFor(first.from)} />}
        {!first && circles.length > 0 && <Quiet circles={circles} />}
      </div>
      <div className="beyond">
        {home.parentRequests.length > 0 && (
          <div className="on-paper">
            <ParentRequests />
          </div>
        )}
        <Waiting others={others} home={home} figureFor={figureFor} />
        <Hills circles={circles} />
        <div className="after-hills">
          <NeedHelp />
        </div>
      </div>
      <Ask />
    </main>
  )
}

/** At the bottom of home, whatever is above it. */
function Ask() {
  return (
    <Link to="/ask" className="foot" data-step="home.ask">
      <Icon name="lamp" />
      {useWords().bar.ask}
    </Link>
  )
}

function ToMe({ home: { me } }: { home: Home }) {
  const copy = useWords()
  return (
    <Link to="/me" className="small-light" aria-label={copy.me.open} data-step="me.open">
      <Puppet figure={figureOf({ id: me.id, callName: null })} />
    </Link>
  )
}

const STEPS = { story: 'home.new-answer', question: 'home.new-question', reply: undefined }

const newsOf = ({ kind, sideOf, from }: NewsItem, copy: Said) =>
  (sideOf ? copy.gathering.side : copy.home.news[kind])({ name: from.name ?? copy.somebody })

/** A question is answered where it is heard. Whoever wasn't asked just sees it there. */
const addressOf = ({ kind, threadId }: NewsItem) => `/threads/${threadId}${kind === 'question' ? '/tell' : ''}`

/** Feet on the hill, and the head well inside the light. */
const inTheLight = (figure: Figure) => ({ figure, x: 172, y: 304, size: 240 / Math.max(200, CAST[figure].tall) })

function OnTheStage({ news, figure }: { news: NewsItem; figure: Figure }) {
  const copy = useWords()
  const name = news.from.name ?? copy.somebody
  return (
    <Link to={addressOf(news)} className="stage" data-step={STEPS[news.kind]}>
      <span className="heaven">
        <Lit>
          <OnStage {...inTheLight(figure)} />
        </Lit>
      </span>
      <span className="shout">
        {news.kind === 'story' && !news.sideOf ? copy.home.answered({ name }) : newsOf(news, copy)}
      </span>
      <span>
        {news.circleName}
        {news.forChild && ` · ${copy.forChild({ name: news.forChild.name })}`}
      </span>
      <span className="press">
        <Icon name="play" />
        {news.kind === 'question' ? copy.home.hearQuestion : copy.home.listen}
      </span>
    </Link>
  )
}

function Quiet({ circles }: { circles: Circle[] }) {
  const copy = useWords()
  const [alone] = circles.every(({ members }) => members.length === 1) ? circles : []
  if (alone) {
    return (
      <div className="quietly">
        <p className="large">{copy.start.onlyYou({ circle: alone.name })}</p>
        <Link to={`/circles/${alone.id}/invite`} className="press" data-step="invite.open">
          {copy.invite.open}
        </Link>
      </div>
    )
  }
  return (
    <div className="quietly">
      <div className="heaven">
        <QuietNight />
      </div>
      <p className="soft">{copy.home.nothingNew}</p>
      <p className="title">{copy.home.askIdea}</p>
    </div>
  )
}

/** A thin moon, and a lamp that nobody has lit yet. */
function QuietNight() {
  return (
    <svg className="lit" viewBox="0 0 360 212" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <path className="moon" d="M268 22a62 62 0 10 34 106a72 72 0 01-34-106z" />
      <Stars />
      <path className="near-hill" d="M-900 214Q180 120 1260 214V216H-900Z" />
      <g transform="translate(180 176)">
        <path className="lamp-body" d="M-46-26H46Q40-6 14-3V8H24V16H-24V8H-14V-3Q-40-6-46-26Z" />
        <path className="wick" d="M0-58Q15-42 0-28Q-15-42 0-58Z" />
      </g>
    </svg>
  )
}

interface WaitingProps {
  others: NewsItem[]
  home: Home
  figureFor: (who: Named) => Figure
}

function Waiting({ others, home, figureFor }: WaitingProps) {
  const copy = useWords()
  return (
    <>
      {others.length > 0 && (
        <section className="waits">
          <h2>{copy.home.alsoNew}</h2>
          <ul className="stack">
            {others.map((one) => (
              <li key={one.turnId}>
                <Link to={addressOf(one)} className="row" data-step={STEPS[one.kind]}>
                  <span className="small-light">
                    <Puppet figure={figureFor(one.from)} />
                  </span>
                  <span className="grow">
                    <b>{newsOf(one, copy)}</b>
                    <br />
                    <span className="soft">{one.circleName}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Envelopes {...home} />
      {home.circles.length > 0 && <ToLetters />}
    </>
  )
}

/** Only who it is from, and when. What is in it stays a surprise. */
function Envelopes({ envelopes, circles }: Pick<Home, 'envelopes' | 'circles'>) {
  const copy = useWords()
  if (envelopes.length === 0) return null
  const members = circles.flatMap((circle) => circle.members)
  return (
    <section className="waits">
      <h2>{copy.envelopes.title}</h2>
      <ul className="stack">
        {envelopes.map(({ id, from, landsOn, forChild }) => (
          <li key={id} className="row" data-step="home.envelope">
            <Phase is="half" />
            <span className="grow">
              <b>{copy.envelopes.from({ name: nameIn(members, from) ?? copy.somebody })}</b>
              <br />
              <span className="soft">
                {copy.envelopes.lands({ day: onDay(landsOn) })}
                {forChild && ` · ${copy.forChild({ name: forChild.name })}`}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Only while there is one, or it would lead to an empty page. */
function ToLetters() {
  const copy = useWords()
  const [state] = useLettersOut()
  if (state.show !== 'ready' || state.data.letters.length === 0) return null
  return (
    <div className="waits">
      <Link to="/letters" className="row on" data-step="letters.open">
        <Phase is="half" />
        <b>{copy.letters.open}</b>
      </Link>
    </div>
  )
}

/** More of them wouldn't fit on one hill. */
const MOST = 6

/** Each circle stands on a hill of its own. */
function Hills({ circles }: Pick<Home, 'circles'>) {
  const copy = useWords()
  const { shown, more } = onRing(circles)
  if (circles.length === 0) return null
  return (
    <nav className="hills" aria-label={copy.circles.title}>
      {shown.map((circle) => (
        <Link key={circle.id} to={`/circles/${circle.id}`} className="hill" data-step="circle.open">
          <span className="row">
            <span className="sign grow name">{circle.name}</span>
            {circle.hasNew && <span className="new">{copy.circles.new}</span>}
          </span>
          <span className="family">
            {circle.members.slice(0, MOST).map((member) => (
              <Puppet key={member.id} figure={figureOf(member)} />
            ))}
          </span>
        </Link>
      ))}
      <Link to="/circles" className="hill last">
        {more > 0 ? copy.home.all({ count: circles.length }) : copy.circles.title}
      </Link>
    </nav>
  )
}
