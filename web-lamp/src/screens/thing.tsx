import type { Check, ForChild, Letter, Media, Memory, Named, Post, SafetyThing } from '@anvaya/shared'
import type { ReactNode } from 'react'
import { canTakeBack, nameIn, useSounds, useThing } from '../../../web/src/flows'
import type { Stopped, Thing, ThingPage, Which } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import type { Said } from '../copy'
import { happenedOn } from '../../../web-grey/src/dates'
import { StoppedNote } from '../parts/calm'
import { CheckNote } from '../parts/check-note'
import { Files } from '../parts/files'
import type { Sounds } from '../parts/files'
import { AboutLetter } from '../parts/letter'
import { MyPost, Trouble } from '../parts/mine'
import { NotNow, Page } from '../parts/page'
import { SomethingWrong } from '../parts/something-wrong'
import { figureFrom } from '../puppets/who'
import { WhoSees } from '../parts/who-sees'
import { Link } from '../../../web-grey/src/router'

type Seen = Pick<ThingPage, 'me' | 'members'> & { sounds: Sounds; again: () => void }

/** A post, a letter or a memory by itself. */
export function ThingScreen({ which }: { which: Which }) {
  const [state, flow] = useThing(which)
  const sounds = useSounds()
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { me, members, thing } = state.data
  const seen = { me, members, sounds, again: () => void flow.open() }
  if (state.data.doing.is === 'taken_away') return <Gone thing={thing} how={state.data.doing.how} />
  switch (thing.kind) {
    case 'post':
      return (
        <PostPage post={thing.post} seen={seen}>
          {thing.post.circles && <MyPost post={thing.post} page={state.data} flow={flow} />}
        </PostPage>
      )
    case 'letter':
      return (
        <LetterPage letter={thing.letter} seen={seen}>
          <AboutLetter letter={thing.letter} page={state.data} flow={flow} />
        </LetterPage>
      )
    case 'memory':
      return (
        <MemoryPage memory={thing.memory} seen={seen}>
          {thing.memory.circles && (
            <>
              <WhoSees thing={thing.memory} page={state.data} flow={flow} />
              <Trouble page={state.data} flow={flow} />
            </>
          )}
        </MemoryPage>
      )
  }
}

function Gone({ thing, how }: { thing: Thing; how: Stopped }) {
  const copy = useWords()
  const isForAll = thing.kind === 'post' || (thing.kind === 'letter' && canTakeBack(thing.letter))
  return (
    <Page title={copy.mine.gone.title} quiet>
      {how === 'gone' ? (
        <p className="soft">{isForAll ? copy.mine.gone.text : copy.mine.gone.removed}</p>
      ) : (
        <StoppedNote how={how} />
      )}
      <Link to="/" className="press" data-step="thing.gone">
        {copy.sent.done}
      </Link>
    </Page>
  )
}

/** Null for themselves. */
const whoIs = ({ me, members }: Seen, who: Named, copy: Said) =>
  who.personId === me.id ? null : (nameIn(members, who) ?? copy.somebody)

function fromWhom(name: string | null, { yourLetter, letterFrom }: Said['thing']): string {
  return name === null ? yourLetter : letterFrom({ name })
}

function toWhom({ to }: Letter, seen: Seen, copy: Said): string {
  if (!to) return copy.thing.toAll
  const name = whoIs(seen, to, copy)
  return name === null ? copy.thing.toYou : copy.thing.to({ name })
}

function PostPage({ post, seen, children }: { post: Post; seen: Seen; children: ReactNode }) {
  const [{ words: copy, tag }] = useLanguage()
  const { happened, changed, circles, forChild } = post
  return (
    <Page
      title={whoIs(seen, post.author, copy) ?? copy.thing.yours}
      back={backTo(circles?.[0])}
      who={figureFrom(seen.members, post.author)}
      scene={
        <About forChild={forChild}>
          {happened && <span>{happenedOn(happened, tag)}</span>}
          {changed && <span>{copy.thing.changed}</span>}
          {circles?.length === 0 && <span>{copy.thing.private}</span>}
        </About>
      }
    >
      <Checked thing={post} what={{ kind: 'post', id: post.id }} again={seen.again} />
      <Said thing={post} sounds={seen.sounds} />
      {children}
      <SomethingWrong what={{ kind: 'post', id: post.id }} by={post.author} me={seen.me} />
    </Page>
  )
}

/** So few letters can be so large that they fill the page. */
const SHORT = 180

function LetterPage({ letter, seen, children }: { letter: Letter; seen: Seen; children: ReactNode }) {
  const copy = useWords()
  return (
    <Page
      title={fromWhom(whoIs(seen, letter.from, copy), copy.thing)}
      back={backTo(letter.circles[0])}
      who={figureFrom(seen.members, letter.from)}
      scene={
        <About forChild={letter.forChild}>
          <span>{toWhom(letter, seen, copy)}</span>
        </About>
      }
    >
      <Checked thing={letter} what={{ kind: 'letter', id: letter.id }} again={seen.again} />
      <div className={`the-letter ${(letter.text?.length ?? 0) > SHORT ? '' : 'is-short'}`}>
        <Said thing={letter} sounds={seen.sounds} />
      </div>
      <div className="letters-end">
        {children}
        <SomethingWrong what={{ kind: 'letter', id: letter.id }} by={letter.from} me={seen.me} />
      </div>
    </Page>
  )
}

function MemoryPage({ memory, seen, children }: { memory: Memory; seen: Seen; children: ReactNode }) {
  const [{ words: copy, tag }] = useLanguage()
  const { title, owner, happened, text, things, someForOthers, circles } = memory
  const by = whoIs(seen, owner, copy)
  return (
    <Page
      title={title}
      back={backTo(circles?.[0])}
      who={figureFrom(seen.members, owner)}
      scene={
        <About>
          <span>{by === null ? copy.thing.yourMemory : copy.thing.memoryBy({ name: by })}</span>
          {happened && <span>{happenedOn(happened, tag)}</span>}
        </About>
      }
    >
      <Checked thing={memory} what={{ kind: 'memory', id: memory.id }} again={seen.again} />
      {text && <p className="large written">{text}</p>}
      {!text && things.length === 0 && !someForOthers && <p className="soft">{copy.thing.empty}</p>}
      {things.map((thing) => (
        <Inside key={thing.id} thing={thing} sounds={seen.sounds} />
      ))}
      {someForOthers && <p className="soft">{copy.thing.more}</p>}
      {children}
      <SomethingWrong what={{ kind: 'memory', id: memory.id }} by={owner} me={seen.me} />
    </Page>
  )
}

const backTo = (circleId: string | undefined) => (circleId === undefined ? '/' : `/circles/${circleId}`)

function Inside({ thing: { post, letter, media, turn }, sounds }: { thing: Memory['things'][number]; sounds: Sounds }) {
  const copy = useWords()
  if (media) return <Files media={[media]} sounds={sounds} />
  if (turn) {
    return (
      <Link to={`/threads/${turn.threadId}`} className="word large">
        {copy.thing.conversation}
      </Link>
    )
  }
  const said = post ?? letter
  return said && <Said thing={said} sounds={sounds} />
}

function About({ forChild, children }: { forChild?: ForChild | undefined; children: ReactNode }) {
  const copy = useWords()
  return (
    <p className="about">
      {forChild && <span>{copy.forChild({ name: forChild.name })}</span>}
      {children}
    </p>
  )
}

interface CheckedProps {
  thing: { check?: Check | undefined; forChild?: ForChild | undefined }
  what: SafetyThing
  again: () => void
}
function Checked({ thing: { check, forChild }, what, again }: CheckedProps) {
  return <CheckNote check={check} forChild={forChild !== undefined} what={what} again={again} />
}

function Said({ thing: { text, textFrom, media }, sounds }: { thing: SaidThing; sounds: Sounds }) {
  const copy = useWords()
  return (
    <>
      {text !== null && (
        <p className="large written" data-step="thing.words">
          {text}
        </p>
      )}
      {textFrom && <p className="small soft">{copy.thing.textFrom[textFrom]}</p>}
      <Files media={media} sounds={sounds} />
    </>
  )
}
interface SaidThing {
  text: string | null
  textFrom?: Post['textFrom']
  media: Media[]
}
