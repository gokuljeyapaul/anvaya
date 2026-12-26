import { ChildId, CircleId, LetterId, MemoryId, PostId, ThreadId, TurnId } from '@anvaya/shared'
import type { ReactNode } from 'react'
import { useChildsPhone } from '../../web/src/flows'
import { useAddress } from '../../web-grey/src/router'
import { useLanguage } from './copy'
import { useWasOpened } from './parts/beside'
import { NothingHere } from './parts/nothing-here'
import { AdminScreen } from './screens/admin'
import { AloudScreen } from './screens/aloud'
import { AnswerScreen } from './screens/answer'
import { AskScreen } from './screens/ask'
import { BlockingScreen } from './screens/blocking'
import { ChildViewScreen } from './screens/child-view'
import { ChildScreen } from './screens/child'
import { ChildrenScreen } from './screens/children'
import { CircleScreen } from './screens/circle'
import { ForTheShelfScreen } from './screens/for-the-shelf'
import { GatheringScreen } from './screens/gathering'
import { CirclesScreen } from './screens/circles'
import { HomeScreen } from './screens/home'
import { InviteScreen } from './screens/invite'
import { JoinScreen } from './screens/join'
import { LettersScreen } from './screens/letters'
import { MeScreen } from './screens/me'
import { MyTagScreen } from './screens/my-tag'
import { MyVoiceScreen } from './screens/my-voice'
import { NewMemoryScreen } from './screens/new-memory'
import { PostScreen } from './screens/post'
import { ReportScreen } from './screens/report'
import { ReportsScreen } from './screens/reports'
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
  ['/me/memory', <NewMemoryScreen key="/me/memory" />],
  ['/me/voice', <MyVoiceScreen key="/me/voice" />],
  ['/letters', <LettersScreen key="/letters" />],
  ['/me/ways-in', <WaysInScreen key="/me/ways-in" />],
  ['/me/reports', <ReportsScreen key="/me/reports" />],
  ['/me/blocked', <BlockingScreen key="/me/blocked" />],
  ['/admin', <AdminScreen key="/admin" />],
  ['/answer', <AnswerScreen key="/answer" />],
  ['/join', <JoinScreen key="/join" />],
  ['/sign-up', <SignUpScreen key="/sign-up" />],
])

const OF_A_CIRCLE = new Map<string | undefined, typeof InviteScreen>([
  ['invite', InviteScreen],
  ['aloud', AloudScreen],
  ['who', MyTagScreen],
])

export function App() {
  const [{ isReady }] = useLanguage()
  const isAChilds = useChildsPhone()
  // Or English is there for a moment, before the words of another language.
  if (!isReady) return null
  return isAChilds ? <ChildViewScreen /> : <Place />
}

function Place() {
  const address = useAddress()
  const { pathname, searchParams } = new URL(address, window.location.origin)
  const list = useWasOpened(pathname)
  if (list !== null) {
    const opened =
      list === pathname ? null : { from: list, it: <OneOf pathname={pathname} added={searchParams.get('added')} /> }
    return <List path={list} opened={opened} />
  }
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
  if (pathname === '/children') return <ChildrenScreen key={address} from={given('circle')} />
  if (pathname === '/post') return <PostScreen key={address} circleId={given('circle')} childId={given('child')} />
  if (pathname === '/report') return <ReportScreen key={address} asked={searchParams} />
  return <OneOf pathname={pathname} added={searchParams.get('added')} />
}

type Opened = NonNullable<Parameters<typeof TimelineScreen>[0]['opened']>

/** A timeline, by itself or with something that was opened from it. It stays the same page, so nothing is lost. */
function List({ path, opened }: { path: string; opened: Opened | null }) {
  const [, , id] = path.split('/')
  const circle = CircleId.safeParse(id)
  if (!circle.success) return path === '/me/timeline' ? <TimelineScreen opened={opened} /> : <NothingHere />
  return <CircleScreen key={path} circleId={circle.data} opened={opened} />
}

interface More {
  /** What follows in the address, as in `/children/:id/:then/:which`. */
  then: string | undefined
  which: string | undefined
  isNew: boolean
}
type Show = (id: string, more: More) => ReactNode

/** Pages of one thing, by the first word of their address. */
const ONE = new Map<string, Show>([
  [
    'circles',
    withId(CircleId, (id, { then }) => {
      const Screen = OF_A_CIRCLE.get(then)
      return Screen ? <Screen key={id} circleId={id} /> : <CircleScreen key={id} circleId={id} opened={null} />
    }),
  ],
  [
    'threads',
    withId(ThreadId, (id, { then, isNew }) => {
      if (then === 'tell') return <TellScreen key={id} threadId={id} />
      if (then === 'side') return <SideScreen key={id} threadId={id} />
      return <GatheringScreen key={id} threadId={id} isNew={isNew} />
    }),
  ],
  ['posts', withId(PostId, (id) => <ThingScreen key={id} which={{ kind: 'post', id }} />)],
  ['letters', withId(LetterId, (id) => <ThingScreen key={id} which={{ kind: 'letter', id }} />)],
  ['memories', withId(MemoryId, (id) => <ThingScreen key={id} which={{ kind: 'memory', id }} />)],
  [
    'children',
    withId(ChildId, (id, { then, which }) => {
      const story = then === 'stories' ? TurnId.safeParse(which) : null
      if (story?.success) return <ForTheShelfScreen key={story.data} childId={id} turnId={story.data} />
      return <ChildScreen key={id} childId={id} />
    }),
  ],
])

interface Reads<T> {
  safeParse: (given: string) => { success: true; data: T } | { success: false }
}
/** Nothing for an address that can't be one. */
function withId<T>(kind: Reads<T>, show: (id: T, more: More) => ReactNode): Show {
  return (given, more) => {
    const id = kind.safeParse(given)
    return id.success ? show(id.data, more) : null
  }
}

function OneOf({ pathname, added }: { pathname: string; added: string | null }) {
  const [, place = '', id = '', then, which] = pathname.split('/')
  return ONE.get(place)?.(id, { then, which, isNew: added !== null }) ?? <NothingHere />
}
