import { ChildId, CircleId, LetterId, MemoryId, PostId, ThreadId } from '@anvaya/shared'
import type { ReactNode } from 'react'
import { useLanguage, useWords } from './copy'
import { Page } from './parts/page'
import { useAddress } from './router'
import { AnswerScreen } from './screens/answer'
import { AskScreen } from './screens/ask'
import { ChildScreen } from './screens/child'
import { ChildrenScreen } from './screens/children'
import { CircleScreen } from './screens/circle'
import { GatheringScreen } from './screens/gathering'
import { CirclesScreen } from './screens/circles'
import { HomeScreen } from './screens/home'
import { InviteScreen } from './screens/invite'
import { JoinScreen } from './screens/join'
import { LettersScreen } from './screens/letters'
import { MeScreen } from './screens/me'
import { PostScreen } from './screens/post'
import { SideScreen } from './screens/side'
import { SignUpScreen } from './screens/sign-up'
import { TellScreen } from './screens/tell'
import { ThingScreen } from './screens/thing'
import { WaysInScreen } from './screens/ways-in'

const PLACES = new Map<string, ReactNode>([
  ['/', <HomeScreen key="/" />],
  ['/circles', <CirclesScreen key="/circles" />],
  ['/me', <MeScreen key="/me" />],
  ['/children', <ChildrenScreen key="/children" />],
  ['/letters', <LettersScreen key="/letters" />],
  ['/me/ways-in', <WaysInScreen key="/me/ways-in" />],
  ['/answer', <AnswerScreen key="/answer" />],
  ['/join', <JoinScreen key="/join" />],
  ['/sign-up', <SignUpScreen key="/sign-up" />],
])

export function App() {
  const [{ isReady }] = useLanguage()
  const address = useAddress()
  // Or English is there for a moment, before the words of another language.
  if (!isReady) return null
  const { pathname, searchParams } = new URL(address, window.location.origin)
  const place = PLACES.get(pathname)
  if (place) return place
  const given = (name: string) => searchParams.get(name) ?? undefined
  if (pathname === '/ask') {
    const start = {
      ...{ personId: given('person'), circleId: given('circle'), words: given('words') },
      ...{ gatheringId: given('gathering'), startedFrom: given('startedFrom'), insteadOf: given('insteadOf') },
      childId: given('child'),
    }
    return <AskScreen key={address} start={start} />
  }
  if (pathname === '/post') return <PostScreen key={address} circleId={given('circle')} childId={given('child')} />
  return <OneOf pathname={pathname} added={searchParams.get('added')} />
}

type Show = (id: string, then: string | undefined, isNew: boolean) => ReactNode

/** Pages of one thing, by the first word of their address. */
const ONE = new Map<string, Show>([
  [
    'circles',
    withId(CircleId, (id, then) => {
      const Screen = then === 'invite' ? InviteScreen : CircleScreen
      return <Screen key={id} circleId={id} />
    }),
  ],
  [
    'threads',
    withId(ThreadId, (id, then, isNew) => {
      if (then === 'tell') return <TellScreen key={id} threadId={id} />
      if (then === 'side') return <SideScreen key={id} threadId={id} />
      return <GatheringScreen key={id} threadId={id} isNew={isNew} />
    }),
  ],
  ['posts', withId(PostId, (id) => <ThingScreen key={id} which={{ kind: 'post', id }} />)],
  ['letters', withId(LetterId, (id) => <ThingScreen key={id} which={{ kind: 'letter', id }} />)],
  ['memories', withId(MemoryId, (id) => <ThingScreen key={id} which={{ kind: 'memory', id }} />)],
  ['children', withId(ChildId, (id) => <ChildScreen key={id} childId={id} />)],
])

interface Reads<T> {
  safeParse: (given: string) => { success: true; data: T } | { success: false }
}
/** Nothing for an address that can't be one. */
function withId<T>(kind: Reads<T>, show: (id: T, then: string | undefined, isNew: boolean) => ReactNode): Show {
  return (given, then, isNew) => {
    const id = kind.safeParse(given)
    return id.success ? show(id.data, then, isNew) : null
  }
}

function OneOf({ pathname, added }: { pathname: string; added: string | null }) {
  const copy = useWords()
  const [, place = '', id = '', then] = pathname.split('/')
  const shown = ONE.get(place)?.(id, then, added !== null)
  if (shown) return shown
  return (
    <Page title={copy.trouble.not_found.title} back="/">
      <p className="soft">{copy.trouble.not_found.text}</p>
    </Page>
  )
}
