import { CircleId, ThreadId } from '@anvaya/shared'
import { en } from './copy/en'
import { Page } from './parts/page'
import { useAddress } from './router'
import { AnswerScreen } from './screens/answer'
import { AskScreen } from './screens/ask'
import { CircleScreen } from './screens/circle'
import { CirclesScreen, HomeScreen } from './screens/home'
import { ListenScreen } from './screens/listen'

export function App() {
  const address = useAddress()
  const { pathname, searchParams } = new URL(address, window.location.origin)
  if (pathname === '/') return <HomeScreen />
  if (pathname === '/circles') return <CirclesScreen />
  if (pathname === '/answer') return <AnswerScreen />
  if (pathname === '/ask') {
    const given = (name: string) => searchParams.get(name) ?? undefined
    const start = { personId: given('person'), circleId: given('circle'), words: given('words') }
    return <AskScreen key={address} start={start} />
  }
  return <OneOf pathname={pathname} />
}

function OneOf({ pathname }: { pathname: string }) {
  const [, place, id = ''] = pathname.split('/')
  const circleId = CircleId.safeParse(id)
  if (place === 'circles' && circleId.success) return <CircleScreen key={id} circleId={circleId.data} />
  const threadId = ThreadId.safeParse(id)
  if (place === 'threads' && threadId.success) return <ListenScreen key={id} threadId={threadId.data} />
  return (
    <Page title={en.trouble.not_found.title} back="/">
      <p className="soft">{en.trouble.not_found.text}</p>
    </Page>
  )
}
