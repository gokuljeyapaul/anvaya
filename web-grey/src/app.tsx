import { CircleId, LetterId, MemoryId, PostId, ThreadId } from '@anvaya/shared'
import type { ReactNode } from 'react'
import type { Which } from '../../web/src/flows'
import { useLanguage, useWords } from './copy'
import { Page } from './parts/page'
import { useAddress } from './router'
import { AloudScreen } from './screens/aloud'
import { AnswerScreen } from './screens/answer'
import { AskScreen } from './screens/ask'
import { CircleScreen } from './screens/circle'
import { GatheringScreen } from './screens/gathering'
import { CirclesScreen } from './screens/circles'
import { HomeScreen } from './screens/home'
import { InviteScreen } from './screens/invite'
import { JoinScreen } from './screens/join'
import { LettersScreen } from './screens/letters'
import { MeScreen } from './screens/me'
import { MyVoiceScreen } from './screens/my-voice'
import { NewMemoryScreen } from './screens/new-memory'
import { PostScreen } from './screens/post'
import { SideScreen } from './screens/side'
import { SignUpScreen } from './screens/sign-up'
import { TellScreen } from './screens/tell'
import { ThingScreen } from './screens/thing'
import { TimelineScreen } from './screens/timeline'
import { WaysInScreen } from './screens/ways-in'

const PLACES = new Map<string, ReactNode>([
  ['/', <HomeScreen key="/" />],
  ['/circles', <CirclesScreen key="/circles" />],
  ['/me', <MeScreen key="/me" />],
  ['/me/timeline', <TimelineScreen key="/me/timeline" />],
  ['/me/memory', <NewMemoryScreen key="/me/memory" />],
  ['/me/voice', <MyVoiceScreen key="/me/voice" />],
  ['/letters', <LettersScreen key="/letters" />],
  ['/me/ways-in', <WaysInScreen key="/me/ways-in" />],
  ['/answer', <AnswerScreen key="/answer" />],
  ['/join', <JoinScreen key="/join" />],
  ['/sign-up', <SignUpScreen key="/sign-up" />],
])

const OF_A_CIRCLE = new Map<string | undefined, typeof CircleScreen>([
  ['invite', InviteScreen],
  ['aloud', AloudScreen],
])

export function App() {
  const [{ isReady }] = useLanguage()
  const address = useAddress()
  // Or English is there for a moment, before the words of another language.
  if (!isReady) return null
  const { pathname, searchParams } = new URL(address, window.location.origin)
  const place = PLACES.get(pathname)
  if (place) return place
  if (pathname === '/ask') {
    const given = (name: string) => searchParams.get(name) ?? undefined
    const start = {
      ...{ personId: given('person'), circleId: given('circle'), words: given('words') },
      ...{ gatheringId: given('gathering'), startedFrom: given('startedFrom'), insteadOf: given('insteadOf') },
    }
    return <AskScreen key={address} start={start} />
  }
  if (pathname === '/post') return <PostScreen key={address} circleId={searchParams.get('circle') ?? undefined} />
  return <OneOf pathname={pathname} added={searchParams.get('added')} />
}

function OneOf({ pathname, added }: { pathname: string; added: string | null }) {
  const copy = useWords()
  const [, place, id = '', then] = pathname.split('/')
  const circleId = CircleId.safeParse(id)
  if (place === 'circles' && circleId.success) {
    const Screen = OF_A_CIRCLE.get(then) ?? CircleScreen
    return <Screen key={id} circleId={circleId.data} />
  }
  const threadId = ThreadId.safeParse(id)
  if (place === 'threads' && threadId.success) {
    if (then === 'tell') return <TellScreen key={id} threadId={threadId.data} />
    if (then === 'side') return <SideScreen key={id} threadId={threadId.data} />
    return <GatheringScreen key={id} threadId={threadId.data} isNew={added !== null} />
  }
  const which = thingAt(place, id)
  if (which) return <ThingScreen key={id} which={which} />
  return (
    <Page title={copy.trouble.not_found.title} back="/">
      <p className="soft">{copy.trouble.not_found.text}</p>
    </Page>
  )
}

function thingAt(place: string | undefined, given: string): Which | null {
  if (place === 'posts') return whichIs(PostId.safeParse(given), (id) => ({ kind: 'post', id }))
  if (place === 'letters') return whichIs(LetterId.safeParse(given), (id) => ({ kind: 'letter', id }))
  if (place === 'memories') return whichIs(MemoryId.safeParse(given), (id) => ({ kind: 'memory', id }))
  return null
}

const whichIs = <T,>(read: { success: true; data: T } | { success: false }, make: (id: T) => Which) =>
  read.success ? make(read.data) : null
