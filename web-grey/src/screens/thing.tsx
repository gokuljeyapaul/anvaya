import type { Check, ForChild, Letter, Media, Memory, Named, Post } from '@anvaya/shared'
import type { ReactNode } from 'react'
import { canTakeBack, nameIn, useSounds, useThing } from '../../../web/src/flows'
import type { Thing, ThingPage, Which } from '../../../web/src/flows'
import { en } from '../copy/en'
import { happenedOn } from '../dates'
import { CheckNote } from '../parts/check-note'
import { Files } from '../parts/files'
import type { Sounds } from '../parts/files'
import { AboutLetter } from '../parts/letter'
import { MyPost } from '../parts/mine'
import { NotNow, Page } from '../parts/page'
import { Link } from '../router'

type Seen = Pick<ThingPage, 'me' | 'members'> & { sounds: Sounds }

/** A post, a letter or a memory by itself. */
export function ThingScreen({ which }: { which: Which }) {
  const [state, flow] = useThing(which)
  const sounds = useSounds()
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { me, members, thing } = state.data
  const seen = { me, members, sounds }
  if (state.data.doing.is === 'taken_away') return <Gone thing={thing} />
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
      return <MemoryPage memory={thing.memory} seen={seen} />
  }
}

function Gone({ thing }: { thing: Thing }) {
  const isForAll = thing.kind === 'post' || (thing.kind === 'letter' && canTakeBack(thing.letter))
  return (
    <Page title={en.mine.gone.title}>
      <p className="soft">{isForAll ? en.mine.gone.text : en.mine.gone.removed}</p>
      <Link to="/" className="big end" data-step="thing.gone">
        {en.sent.done}
      </Link>
    </Page>
  )
}

/** Null for themselves. */
const whoIs = ({ me, members }: Seen, who: Named) =>
  who.personId === me.id ? null : (nameIn(members, who) ?? en.somebody)

function PostPage({ post, seen, children }: { post: Post; seen: Seen; children: ReactNode }) {
  const { happened, changed, circles, check, forChild } = post
  return (
    <Page title={whoIs(seen, post.author) ?? en.thing.yours} back={backTo(circles?.[0])}>
      <About forChild={forChild}>
        {happened && <span>{happenedOn(happened)}</span>}
        {changed && <span>{en.thing.changed}</span>}
        {circles?.length === 0 && <span>{en.thing.private}</span>}
      </About>
      <Checked check={check} forChild={forChild} />
      <Said thing={post} sounds={seen.sounds} />
      {children}
    </Page>
  )
}

function LetterPage({ letter, seen, children }: { letter: Letter; seen: Seen; children: ReactNode }) {
  const { to, check, forChild } = letter
  return (
    <Page title={en.thing.letterFrom(whoIs(seen, letter.from))} back="/">
      <About forChild={forChild}>
        <span>{en.thing.to(to && (whoIs(seen, to) ?? en.thing.you))}</span>
      </About>
      <Checked check={check} forChild={forChild} />
      <Said thing={letter} sounds={seen.sounds} />
      {children}
    </Page>
  )
}

function MemoryPage({ memory, seen }: { memory: Memory; seen: Seen }) {
  const { title, owner, happened, text, things, someForOthers, check, circles } = memory
  return (
    <Page title={title} back={backTo(circles?.[0])}>
      <About>
        <span>{en.thing.memoryBy(whoIs(seen, owner))}</span>
        {happened && <span>{happenedOn(happened)}</span>}
      </About>
      <Checked check={check} />
      {text && <p className="quote">{text}</p>}
      {things.length === 0 && !someForOthers && <p className="soft">{en.thing.empty}</p>}
      {things.map((thing) => (
        <Inside key={thing.id} thing={thing} sounds={seen.sounds} />
      ))}
      {someForOthers && <p className="soft">{en.thing.more}</p>}
    </Page>
  )
}

const backTo = (circleId: string | undefined) => (circleId === undefined ? '/' : `/circles/${circleId}`)

function Inside({ thing: { post, letter, media, turn }, sounds }: { thing: Memory['things'][number]; sounds: Sounds }) {
  if (media) return <Files media={[media]} sounds={sounds} />
  if (turn) {
    return (
      <Link to={`/threads/${turn.threadId}`} className="card">
        {en.thing.conversation}
      </Link>
    )
  }
  const said = post ?? letter
  return said && <Said thing={said} sounds={sounds} />
}

function About({ forChild, children }: { forChild?: ForChild | undefined; children: ReactNode }) {
  return (
    <p className="small soft about">
      {forChild && <span>{en.forChild(forChild.name)}</span>}
      {children}
    </p>
  )
}

function Checked({ check, forChild }: { check: Check | undefined; forChild?: ForChild | undefined }) {
  return <CheckNote check={check} words={en.check} forChild={forChild !== undefined} />
}

function Said({ thing: { text, textFrom, media }, sounds }: { thing: SaidThing; sounds: Sounds }) {
  return (
    <>
      {text !== null && (
        <p className="quote written" data-step="thing.words">
          {text}
        </p>
      )}
      {textFrom && <p className="small soft">{en.thing.textFrom[textFrom]}</p>}
      <Files media={media} sounds={sounds} />
    </>
  )
}
interface SaidThing {
  text: string | null
  textFrom?: Post['textFrom']
  media: Media[]
}
