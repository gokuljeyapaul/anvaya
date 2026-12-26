import type { Member, PersonId } from '@anvaya/shared'
import { useState } from 'react'
import { isReadyToPost, nameIn, usePosting } from '../../../web/src/flows'
import type { PostingState } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import type { Said } from '../copy'
import { Icon } from '../parts/icons'
import { NotYet } from '../parts/not-yet'
import { NotNow, Page } from '../parts/page'
import { Picker } from '../parts/picker'
import { ReadForMe } from '../parts/read-for-me'
import { ForWhom, When } from '../parts/for-whom'
import { SeeSent, StillSending, useLeftWhileSending } from '../parts/sending'
import { SignInForm } from '../parts/sign-in-form'
import { Talk } from '../parts/talk'
import { WhenHappened } from '../parts/when-happened'
import { WhichChild } from '../parts/which-child'
import { figureOf } from '../puppets/who'
import { Link } from '../../../web-grey/src/router'
import { SharedScreen } from './shared'

export type PostingFlow = ReturnType<typeof usePosting>[1]
export type Writing = Extract<PostingState, { show: 'writing' }>
interface Props {
  state: Writing
  flow: PostingFlow
}

interface From {
  circleId: string | undefined
  childId: string | undefined
}

export function PostScreen({ circleId, childId }: From) {
  const copy = useWords()
  const [state, flow] = usePosting({ circleId, childId })
  const back = backTo({ circleId, childId })
  const isWriting = state.show === 'writing'
  useLeftWhileSending(isWriting && state.sending, whereItGoes(isWriting ? state.chosen : []))
  if (state.show === 'writing') return <Write state={state} flow={flow} back={back} />
  if (state.show === 'shared') return <SharedScreen state={state} flow={flow} back={back} />
  if (state.show === 'no_circle') {
    return (
      <Page title={copy.post.nobody.title} back="/">
        <p className="soft">{copy.post.nobody.text}</p>
        <Link to="/" className="press">
          {copy.sent.done}
        </Link>
      </Page>
    )
  }
  return <NotNow show={state.show} again={() => void flow.open()} />
}

const whereItGoes = ([first]: string[]) => (first === undefined ? '/' : `/circles/${first}`)

function backTo({ circleId, childId }: From): string {
  if (childId !== undefined) return `/children/${childId}`
  return circleId === undefined ? '/' : `/circles/${circleId}`
}

const WAYS = ['say', 'write', 'picture', 'page'] as const
type Way = (typeof WAYS)[number]
const ICONS = { say: 'microphone', write: 'pen', picture: 'picture', page: 'page' } as const

function Write({ state, flow, back }: Props & { back: string }) {
  const copy = useWords()
  const [way, setWay] = useState<Way>('say')
  return (
    <Page title={copy.post.title} back={back} whoIfRoom={figureOf({ id: state.me.id, callName: null })}>
      <div role="group" aria-label={copy.post.how} className="ways">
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
            {copy.post.ways[one]}
            {isInIt(one, state) && (
              <i className="dot">
                <span className="unseen">{copy.post.inIt}</span>
              </i>
            )}
          </button>
        ))}
      </div>
      <Panel way={way} state={state} flow={flow} />
      {state.circles.length > 1 && <ForWhom state={state} choose={flow.choose} />}
      <WhichChild {...state} choose={flow.chooseChild} step="post.child" />
      <div className="stack roomy aside">
        <When state={state} choose={flow.when} />
        {state.when.is === 'now' && (
          <details className="fold">
            <summary data-step="post.happened">{copy.post.addDate}</summary>
            <WhenHappened was={state.happened} change={flow.happenedIn} />
          </details>
        )}
        <Send state={state} flow={flow} />
      </div>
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
  const copy = useWords()
  if (way === 'write') return <Words way={way} state={state} flow={flow} />
  const files = state.files.filter((one) => isOn(way, one))
  // What AI makes of it has to stand beside where it comes from.
  const hasWords = way === 'picture' ? files.length > 0 : state.reading.is === 'ready'
  return (
    <>
      {way === 'say' ? (
        <Talk {...state} part="post" idle={copy.post.idle} flow={flow} />
      ) : (
        <Picker kind={way} files={files} add={flow.add} remove={flow.remove} />
      )}
      {way !== 'picture' && isInIt(way, state) && <ReadForMe reading={state.reading} way={way} flow={flow} />}
      {hasWords && <Words way={way} state={state} flow={flow} />}
    </>
  )
}

function Words({ way, state: { words }, flow }: Props & { way: Way }) {
  const copy = useWords()
  return (
    <label className="asked">
      <span>{way === 'picture' ? copy.post.caption : copy.post.words}</span>
      <textarea
        className="field"
        placeholder={way === 'write' ? copy.post.placeholder : ''}
        value={words}
        onChange={({ target }) => {
          flow.write(target.value)
        }}
        data-step="post.words"
      />
      {way === 'write' && <span className="small soft">{copy.post.anyLanguage}</span>}
    </label>
  )
}

function CityNeeded({ people, me }: { people: Member[]; me: PersonId }) {
  const copy = useWords()
  const others = people.filter(({ id }) => id !== me)
  return (
    <>
      {others.length > 0 && (
        <p>{copy.post.needCity({ names: others.map(({ name, callName }) => callName ?? name) })}</p>
      )}
      {others.length < people.length && (
        <>
          <p>{copy.post.needMyCity}</p>
          {/* A page beside this one, so that what they wrote stays. */}
          <a href="/me" target="_blank" className="press other" data-step="post.my-city">
            {copy.post.myCity}
          </a>
        </>
      )}
    </>
  )
}

function sendTo([circle, ...more]: string[], copy: Said): string {
  if (circle === undefined) return copy.post.send
  return more.length === 0 ? copy.post.sendTo({ circle }) : copy.post.sendToMore({ count: more.length + 1 })
}

const membersOf = (circles: Writing['circles']) => circles.flatMap(({ members }) => members)

function TroubleNote({ why }: { why: Writing['trouble'] }) {
  const [{ words: copy, langs }] = useLanguage()
  return (
    <p role="alert" lang={why ? langs.post.trouble[why] : undefined}>
      {why && copy.post.trouble[why]}
    </p>
  )
}

/** Sending the same again would only give the same answer. While it waits for somebody else's yes, they can try again. */
const isStuck = ({ trouble, notAllowed }: Writing) =>
  trouble === 'already_sent' || notAllowed.some(({ needsMyYes }) => needsMyYes)

function Send({ state, flow }: Props) {
  const [{ words: copy, langs }] = useLanguage()
  const { trouble, circles, chosen, sending, sentTo, cityNeeded } = state
  const names = (ids: typeof chosen) => circles.filter(({ id }) => ids.includes(id)).map(({ name }) => name)
  return (
    <div className="stack act">
      <TroubleNote why={trouble} />
      <NotYet
        {...state}
        circleName={(circleId) => names([circleId])[0]}
        callOf={(one) => nameIn(membersOf(circles), one)}
        allow={flow.allowChild}
        step="post.allow-child"
      />
      {trouble === 'already_sent' && <SeeSent to={whereItGoes(chosen)} />}
      {sending && <StillSending />}
      <CityNeeded people={cityNeeded} me={state.me.id} />
      {sentTo.length > 0 && <p>{copy.post.sentTo({ names: names(sentTo) })}</p>}
      {trouble === 'signed_out' && <SignInForm done={() => void flow.send()} />}
      {trouble === 'check_needed' ? (
        <>
          <p lang={langs.ask.checkFirst}>{copy.ask.checkFirst}</p>
          <button className="press" lang={langs.post.agree} onClick={() => void flow.agree()} data-step="post.agree">
            {copy.post.agree}
          </button>
        </>
      ) : (
        !isStuck(state) && (
          <button
            className="press"
            disabled={sending || !isReadyToPost(state)}
            onClick={() => void flow.send()}
            data-step="post.send"
          >
            {sending ? copy.post.sending : sendTo(names(chosen), copy)}
          </button>
        )
      )}
    </div>
  )
}
