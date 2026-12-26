import { CircleId, ThreadId } from '@anvaya/shared'
import { en } from './copy/en'
import { Page } from './parts/page'
import { useAddress } from './router'
import { AnswerScreen } from './screens/answer'
import { AskScreen } from './screens/ask'
import { CircleScreen } from './screens/circle'
import { CirclesScreen, HomeScreen } from './screens/home'
import { InviteScreen } from './screens/invite'
import { JoinScreen } from './screens/join'
import { ListenScreen } from './screens/listen'
import { SignUpScreen } from './screens/sign-up'
import { TellScreen } from './screens/tell'

export function App() {
  const address = useAddress()
  const { pathname, searchParams } = new URL(address, window.location.origin)
  if (pathname === '/') return <HomeScreen />
  if (pathname === '/circles') return <CirclesScreen />
  if (pathname === '/answer') return <AnswerScreen />
  if (pathname === '/join') return <JoinScreen />
  if (pathname === '/sign-up') return <SignUpScreen />
  if (pathname === '/ask') {
    const given = (name: string) => searchParams.get(name) ?? undefined
    const start = { personId: given('person'), circleId: given('circle'), words: given('words') }
    return <AskScreen key={address} start={start} />
  }
  return <OneOf pathname={pathname} />
}

function OneOf({ pathname }: { pathname: string }) {
  const [, place, id = '', then] = pathname.split('/')
  const circleId = CircleId.safeParse(id)
  if (place === 'circles' && circleId.success) {
    const Screen = then === 'invite' ? InviteScreen : CircleScreen
    return <Screen key={id} circleId={circleId.data} />
  }
  const threadId = ThreadId.safeParse(id)
  if (place === 'threads' && threadId.success) {
    const Screen = then === 'tell' ? TellScreen : ListenScreen
    return <Screen key={id} threadId={threadId.data} />
  }
  return (
    <Page title={en.trouble.not_found.title} back="/">
      <p className="soft">{en.trouble.not_found.text}</p>
    </Page>
  )
}
