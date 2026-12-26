import type { Member, PersonId } from '@anvaya/shared'
import { useState } from 'react'
import { isReadyToPost, usePosting } from '../../../web/src/flows'
import type { PostingState } from '../../../web/src/flows'
import { en } from '../copy/en'
import { Icon } from '../parts/icons'
import { NotNow, Page } from '../parts/page'
import { Picker } from '../parts/picker'
import { ReadForMe } from '../parts/read-for-me'
import { ForWhom, When } from '../parts/for-whom'
import { SignInForm } from '../parts/sign-in-form'
import { Talk } from '../parts/talk'
import { WhenHappened } from '../parts/when-happened'
import { Link } from '../router'
import { SharedScreen } from './shared'

export type PostingFlow = ReturnType<typeof usePosting>[1]
export type Writing = Extract<PostingState, { show: 'writing' }>
interface Props {
  state: Writing
  flow: PostingFlow
}

export function PostScreen({ circleId }: { circleId: string | undefined }) {
  const [state, flow] = usePosting({ circleId })
  if (state.show === 'writing') return <Write state={state} flow={flow} back={circleId} />
  if (state.show === 'shared') return <SharedScreen state={state} back={circleId} />
  if (state.show === 'no_circle') {
    return (
      <Page title={en.post.nobody.title} back="/">
        <p className="soft">{en.post.nobody.text}</p>
        <Link to="/" className="big end">
          {en.sent.done}
        </Link>
      </Page>
    )
  }
  return <NotNow show={state.show} again={() => void flow.open()} />
}

const WAYS = ['say', 'write', 'picture', 'page'] as const
type Way = (typeof WAYS)[number]
const ICONS = { say: 'microphone', write: 'pen', picture: 'picture', page: 'page' } as const

function Write({ state, flow, back }: Props & { back: string | undefined }) {
  const [way, setWay] = useState<Way>('say')
  return (
    <Page title={en.post.title} back={back === undefined ? '/' : `/circles/${back}`}>
      <div role="group" aria-label={en.post.how} className="ways four">
        {WAYS.map((one) => (
          <button
            key={one}
            aria-pressed={way === one}
            onClick={() => {
              void flow.stop()
              setWay(one)
            }}
            data-step={`post.way-${one}`}
          >
            <Icon name={ICONS[one]} />
            {en.post.ways[one]}
            {isInIt(one, state) && (
              <i className="dot">
                <span className="unseen">{en.post.inIt}</span>
              </i>
            )}
          </button>
        ))}
      </div>
      <Panel way={way} state={state} flow={flow} />
      {state.circles.length > 1 && <ForWhom state={state} choose={flow.choose} />}
      <When state={state} choose={flow.when} />
      {state.when.is === 'now' && (
        <details className="help">
          <summary data-step="post.happened">{en.post.addDate}</summary>
          <WhenHappened was={state.happened} change={flow.happenedIn} />
        </details>
      )}
      <Send state={state} flow={flow} />
    </Page>
  )
}

const isOn = (way: Way, { kind }: Writing['files'][number]) => way === (kind === 'page' ? 'page' : 'picture')

function isInIt(way: Way, { recorder, words, files }: Writing): boolean {
  if (way === 'say') return recorder.is === 'recorded'
  if (way === 'write') return words.trim() !== ''
  return files.some((one) => isOn(way, one))
}

function Panel({ way, state, flow }: Props & { way: Way }) {
  if (way === 'write') return <Words way={way} state={state} flow={flow} />
  const files = state.files.filter((one) => isOn(way, one))
  // What AI makes of it has to stand beside where it comes from.
  const hasWords = way === 'picture' ? files.length > 0 : state.reading.is === 'ready'
  return (
    <>
      {way === 'say' ? (
        <Talk {...state} part="post" idle={en.post.idle} flow={flow} />
      ) : (
        <Picker kind={way} files={files} add={flow.add} remove={flow.remove} />
      )}
      {way !== 'picture' && isInIt(way, state) && <ReadForMe reading={state.reading} way={way} flow={flow} />}
      {hasWords && <Words way={way} state={state} flow={flow} />}
    </>
  )
}

function Words({ way, state: { words }, flow }: Props & { way: Way }) {
  return (
    <label className="col tight">
      <span className="small soft">{way === 'picture' ? en.post.caption : en.post.words}</span>
      <textarea
        className="field"
        placeholder={way === 'write' ? en.post.placeholder : ''}
        value={words}
        onChange={({ target }) => {
          flow.write(target.value)
        }}
        data-step="post.words"
      />
      {way === 'write' && <span className="small soft">{en.post.anyLanguage}</span>}
    </label>
  )
}

const listed = (names: string[]) => new Intl.ListFormat('en-GB').format(names)

function CityNeeded({ people, me }: { people: Member[]; me: PersonId }) {
  const others = people.filter(({ id }) => id !== me)
  return (
    <>
      {others.length > 0 && <p>{en.post.needCity(listed(others.map(({ name, callName }) => callName ?? name)))}</p>}
      {others.length < people.length && (
        <>
          <p>{en.post.needMyCity}</p>
          {/* A page beside this one, so that what they wrote stays. */}
          <a href="/me" target="_blank" className="big quiet" data-step="post.my-city">
            {en.post.myCity}
          </a>
        </>
      )}
    </>
  )
}

function Send({ state, flow }: Props) {
  const { trouble, circles, chosen, sending, sentTo, cityNeeded } = state
  const names = (ids: typeof chosen) => circles.filter(({ id }) => ids.includes(id)).map(({ name }) => name)
  return (
    <div className="col end">
      <p role="alert">{trouble && en.post.trouble[trouble]}</p>
      <CityNeeded people={cityNeeded} me={state.me.id} />
      {sentTo.length > 0 && <p>{en.post.sentTo(listed(names(sentTo)))}</p>}
      {trouble === 'signed_out' && <SignInForm done={() => void flow.send()} />}
      {trouble === 'check_needed' ? (
        <>
          <p className="small soft">{en.ask.checkFirst}</p>
          <button className="big" onClick={() => void flow.agree()} data-step="post.agree">
            {en.post.agree}
          </button>
        </>
      ) : (
        <button
          className="big"
          disabled={sending || !isReadyToPost(state)}
          onClick={() => void flow.send()}
          data-step="post.send"
        >
          {sending ? en.post.sending : chosen.length === 0 ? en.post.sendNobody : en.post.send(names(chosen))}
        </button>
      )}
    </div>
  )
}
