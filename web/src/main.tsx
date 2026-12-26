import { useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { NothingHere } from './components/states/NothingHere'
import { TryAgain } from './components/states/TryAgain'
import { Loading } from './components/states/Loading'
import { call } from './api/index'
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

function load(setPage: (p: Page) => void) {
  void openPage(call, location.pathname, location.search, location.hash).then(setPage)
}

interface NavProps {
  navigate: (path: string) => void
  reload: () => void
}

function renderSecondaryPage(page: Page, { navigate, reload }: NavProps) {
  if (page.show === 'answer') return <AnswerScreen token={page.token} />
  if (page.show === 'thread') return <ListenScreen thread={page.thread} />
  if (page.show === 'circle') return <CircleScreen navigate={navigate} reload={reload} />
  if (page.show === 'ask') return <AskScreen />
  if (page.show === 'timeline') return <TimelineScreen />
  if (page.show === 'cocoon') return <CocoonScreen />
  if (page.show === 'show') return <TheatreScreen />
  if (page.show === 'nothing_here') return <NothingHere />
  return <TryAgain onRetry={reload} />
}

function renderPage(page: Page, props: NavProps) {
  const { navigate, reload } = props
  if (page.show === 'home') return <HomeScreen home={page.home} navigate={navigate} reload={reload} />
  if (page.show === 'sign_in') return <SignInScreen then={page.then} navigate={navigate} />
  if (page.show === 'sign_up') return <SignUpScreen navigate={navigate} />
  if (page.show === 'reset_password') return <ResetPasswordScreen token={page.token} navigate={navigate} />
  if (page.show === 'join') return <JoinScreen token={page.token} navigate={navigate} />
  return renderSecondaryPage(page, props)
}

function App() {
  const [page, setPage] = useState<Page | null>(null)

  function navigate(path: string) {
    history.pushState(null, '', path)
    load(setPage)
  }

  function reload() {
    load(setPage)
  }

  useEffect(() => {
    let cancelled = false
    void openPage(call, location.pathname, location.search, location.hash).then((p) => {
      // Take the secret out of the address bar once we have read it.
      if (location.hash) history.replaceState(null, '', location.pathname + location.search)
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
  return renderPage(page, { navigate, reload })
}

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root element')

createRoot(root).render(<App />)
