import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import type { PageTrouble } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { Link } from '../router'
import { Globe } from './globe'
import { NeedHelp } from './help'
import { Icon } from './icons'
import { Forgotten } from './forgotten'
import { SignInForm } from './sign-in-form'

interface PageProps {
  title: string
  /** For somebody who can't see the title. The same when left out. */
  heading?: ReactNode
  back?: string
  bar?: boolean
  /** Beside the title. */
  corner?: ReactNode
  className?: string
  children?: ReactNode
}

export function Page({ title, heading = title, back, bar = false, corner, className = '', children }: PageProps) {
  const copy = useWords()
  const top = useRef<HTMLHeadingElement>(null)
  // A screen reader then says where they are, as it does for a new page.
  useEffect(() => {
    document.title = `${title} · Anvaya`
    top.current?.focus({ preventScroll: true })
  }, [title])
  return (
    <>
      <main className={`page ${bar ? 'with-bar' : ''} ${className}`}>
        <div className="top">
          {back !== undefined && (
            <Link to={back} className="icon" aria-label={copy.back}>
              <Icon name="back" />
            </Link>
          )}
          <Globe />
        </div>
        <div className="row">
          <h1 ref={top} tabIndex={-1} className="grow">
            {heading}
          </h1>
          {corner}
        </div>
        {children}
        {bar && <NeedHelp />}
      </main>
      {bar && <Bar />}
    </>
  )
}

function Bar() {
  const copy = useWords()
  return (
    <nav className="bar" aria-label={copy.bar.label}>
      <div>
        <Link to="/">
          <Icon name="home" />
          {copy.bar.home}
        </Link>
        <Link to="/ask" className="ask" data-step="home.ask">
          <Icon name="microphone" />
          {copy.bar.ask}
        </Link>
        <Link to="/circles">
          <Icon name="circles" />
          {copy.bar.circles}
        </Link>
      </div>
    </nav>
  )
}

/** They were looking at it, and somebody took it away. Nothing went wrong, and nobody says who did it. */
function Gone() {
  const [{ words: copy, langs }] = useLanguage()
  const { title, text } = copy.calm.gone
  return (
    <Page title={title} heading={<span lang={langs.calm.gone.title}>{title}</span>}>
      <p className="soft" lang={langs.calm.gone.text} data-step="calm.gone">
        {text}
      </p>
      <Link to="/" className="big end">
        {copy.sent.done}
      </Link>
    </Page>
  )
}

/** While something loads, or when it can't be shown. Whoever is signed out signs in here, and stays where they were going. */
export function NotNow({ show, again }: { show: 'loading' | 'gone' | PageTrouble; again: () => void }) {
  const copy = useWords()
  if (show === 'loading') {
    return (
      <Page title={copy.loading} className="middle">
        {null}
      </Page>
    )
  }
  if (show === 'signed_out') {
    return (
      <Page title={copy.signIn.title}>
        <p className="soft">{copy.signIn.text}</p>
        <SignInForm done={again} />
        <Forgotten />
        <p className="small soft middle">{copy.signIn.newHere}</p>
        <Link to="/sign-up" className="plain" data-step="sign-up.open">
          {copy.signUp.open}
        </Link>
        <NeedHelp />
      </Page>
    )
  }
  if (show === 'gone') return <Gone />
  const { title, text } = copy.trouble[show]
  return (
    <Page title={title} {...(show === 'not_found' && { back: '/' })}>
      <p className="soft">{text}</p>
      {show !== 'not_found' && (
        <button className="big end" onClick={again}>
          {copy.tryAgain}
        </button>
      )}
      <NeedHelp />
    </Page>
  )
}
