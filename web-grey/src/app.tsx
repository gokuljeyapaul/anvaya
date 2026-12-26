import { CircleId, LetterId, MemoryId, PostId, ThreadId } from '@anvaya/shared'
import type { ReactNode } from 'react'
import type { Which } from '../../web/src/flows'
import { useLanguage } from './copy'
import { NothingHere } from './parts/nothing-here'
import { useAddress } from './router'
import { AdminScreen } from './screens/admin'
import { AnswerScreen } from './screens/answer'
import { AskScreen } from './screens/ask'
import { BlockingScreen } from './screens/blocking'
import { CircleScreen } from './screens/circle'
import { GatheringScreen } from './screens/gathering'
import { CirclesScreen } from './screens/circles'
import { HomeScreen } from './screens/home'
import { InviteScreen } from './screens/invite'
import { JoinScreen } from './screens/join'
import { LettersScreen } from './screens/letters'
import { MeScreen } from './screens/me'
import { PostScreen } from './screens/post'
import { ReportScreen } from './screens/report'
import { ReportsScreen } from './screens/reports'
import { SideScreen } from './screens/side'
import { SignUpScreen } from './screens/sign-up'
import { TellScreen } from './screens/tell'
import { ThingScreen } from './screens/thing'
import { WaysInScreen } from './screens/ways-in'

const PLACES = new Map<string, ReactNode>([
  ['/', <HomeScreen key="/" />],
  ['/circles', <CirclesScreen key="/circles" />],
  ['/me', <MeScreen key="/me" />],
  ['/letters', <LettersScreen key="/letters" />],
  ['/me/ways-in', <WaysInScreen key="/me/ways-in" />],
  ['/me/reports', <ReportsScreen key="/me/reports" />],
  ['/me/blocked', <BlockingScreen key="/me/blocked" />],
  ['/admin', <AdminScreen key="/admin" />],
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
  if (pathname === '/ask') {
    const given = (name: string) => searchParams.get(name) ?? undefined
    const start = {
      ...{ personId: given('person'), circleId: given('circle'), words: given('words') },
      ...{ gatheringId: given('gathering'), startedFrom: given('startedFrom'), insteadOf: given('insteadOf') },
    }
    return <AskScreen key={address} start={start} />
  }
  if (pathname === '/report') return <ReportScreen key={address} asked={searchParams} />
  if (pathname === '/post') return <PostScreen key={address} circleId={searchParams.get('circle') ?? undefined} />
  return <OneOf pathname={pathname} added={searchParams.get('added')} />
}

function OneOf({ pathname, added }: { pathname: string; added: string | null }) {
  const [, place, id = '', then] = pathname.split('/')
  const circleId = CircleId.safeParse(id)
  if (place === 'circles' && circleId.success) {
    const Screen = then === 'invite' ? InviteScreen : CircleScreen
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
  return <NothingHere />
}

function thingAt(place: string | undefined, given: string): Which | null {
  if (place === 'posts') return whichIs(PostId.safeParse(given), (id) => ({ kind: 'post', id }))
  if (place === 'letters') return whichIs(LetterId.safeParse(given), (id) => ({ kind: 'letter', id }))
  if (place === 'memories') return whichIs(MemoryId.safeParse(given), (id) => ({ kind: 'memory', id }))
  return null
}

const whichIs = <T,>(read: { success: true; data: T } | { success: false }, make: (id: T) => Which) =>
  read.success ? make(read.data) : null
