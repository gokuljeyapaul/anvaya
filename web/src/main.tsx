import { useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { createClient } from './api/client'
import { NothingHere } from './components/states/NothingHere'
import { TryAgain } from './components/states/TryAgain'
import { Loading } from './components/states/Loading'
import { openPage } from './navigation/open-page'
import type { Page } from './navigation/open-page'
import { AnswerScreen } from './screens/answer/AnswerScreen'
import { AskScreen } from './screens/ask/AskScreen'
import { CircleScreen } from './screens/circle/CircleScreen'
import { HomeScreen } from './screens/home/HomeScreen'
import { ResetPasswordScreen } from './screens/home/ResetPasswordScreen'
import { SignInScreen } from './screens/home/SignInScreen'
import { SignUpScreen } from './screens/home/SignUpScreen'
import { JoinScreen } from './screens/join/JoinScreen'
import { ListenScreen } from './screens/listen/ListenScreen'
import { TimelineScreen } from './screens/timeline/TimelineScreen'
import { TheatreScreen } from './screens/theatre/TheatreScreen'
import { CocoonScreen } from './screens/words/CocoonScreen'
import './style.css'

const call = createClient({ baseUrl: '/api' })

function load(setPage: (p: Page) => void) {
  void openPage(call, location.pathname, location.search).then(setPage)
}

function renderContent(page: Page) {
  if (page.show === 'home') return <HomeScreen home={page.home} />
  if (page.show === 'sign_in') return <SignInScreen then={page.then} />
  if (page.show === 'sign_up') return <SignUpScreen />
  if (page.show === 'reset_password') return <ResetPasswordScreen token={page.token} />
  if (page.show === 'join') return <JoinScreen token={page.token} />
  if (page.show === 'answer') return <AnswerScreen token={page.token} />
  if (page.show === 'thread') return <ListenScreen thread={page.thread} />
  return null
}

function renderPage(page: Page, reload: () => void) {
  const content = renderContent(page)
  if (content !== null) return content
  if (page.show === 'circle') return <CircleScreen />
  if (page.show === 'ask') return <AskScreen />
  if (page.show === 'timeline') return <TimelineScreen />
  if (page.show === 'cocoon') return <CocoonScreen />
  if (page.show === 'show') return <TheatreScreen />
  if (page.show === 'nothing_here') return <NothingHere />
  return <TryAgain onRetry={reload} />
}

function App() {
  const [page, setPage] = useState<Page | null>(null)

  useEffect(() => {
    let cancelled = false
    void openPage(call, location.pathname, location.search).then((p) => {
      if (!cancelled) setPage(p)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const onPop = () => {
      load(setPage)
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
    }
  }, [])

  if (page === null) return <Loading />
  return renderPage(page, () => {
    load(setPage)
  })
}

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root element')

createRoot(root).render(<App />)
