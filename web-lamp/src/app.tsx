import { CircleId, PostId, ThreadId } from '@anvaya/shared'
import type { ReactNode } from 'react'
import { useChildsPhone } from '../../web/src/flows'
import { useAddress } from '../../web-grey/src/router'
import { useLanguage } from './copy'
import { NotBuilt } from './parts/not-built'
import { AnswerScreen } from './screens/answer'
import { AskScreen } from './screens/ask'
import { ChildViewScreen } from './screens/child-view'
import { CircleScreen } from './screens/circle'
import { GatheringScreen } from './screens/gathering'
import { HomeScreen } from './screens/home'
import { SignUpScreen } from './screens/sign-up'
import { PostScreen } from './screens/post'

const PLACES = new Map<string, ReactNode>([
  ['/', <HomeScreen key="/" />],
  ['/answer', <AnswerScreen key="/answer" />],
  ['/sign-up', <SignUpScreen key="/sign-up" />],
])

export function App() {
  const [{ isReady }] = useLanguage()
  const isAChilds = useChildsPhone()
  // Or English is there for a moment, before the words of another language.
  if (!isReady) return null
  return isAChilds ? <ChildViewScreen /> : <Place />
}

/** The first look. The other screens of the grey design come once the owner has seen it. */
function Place() {
  const address = useAddress()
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
  return <OneOf pathname={pathname} />
}

function OneOf({ pathname }: { pathname: string }) {
  const [, kind, id = '', then] = pathname.split('/')
  if (then !== undefined) return <NotBuilt />
  const circle = CircleId.safeParse(id)
  if (kind === 'circles' && circle.success) return <CircleScreen key={id} circleId={circle.data} />
  const thread = ThreadId.safeParse(id)
  if (kind === 'threads' && thread.success) return <GatheringScreen key={id} threadId={thread.data} />
  const post = PostId.safeParse(id)
  if (kind === 'posts' && post.success) return <PostScreen key={id} postId={post.data} />
  return <NotBuilt />
}
