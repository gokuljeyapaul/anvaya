import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import type { PageTrouble } from '../../../web/src/flows'
import { en } from '../copy/en'
import { Link } from '../router'
import { NeedHelp } from './help'
import { Icon } from './icons'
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
  const top = useRef<HTMLHeadingElement>(null)
  // A screen reader then says where they are, as it does for a new page.
  useEffect(() => {
    document.title = `${title} · Anvaya`
    top.current?.focus({ preventScroll: true })
  }, [title])
  return (
    <>
      <main className={`page ${bar ? 'with-bar' : ''} ${className}`}>
        {back !== undefined && (
          <Link to={back} className="icon" aria-label={en.back}>
            <Icon name="back" />
          </Link>
        )}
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
  return (
    <nav className="bar" aria-label={en.bar.label}>
      <div>
        <Link to="/">
          <Icon name="home" />
          {en.bar.home}
        </Link>
        <Link to="/ask" className="ask" data-step="home.ask">
          <Icon name="microphone" />
          {en.bar.ask}
        </Link>
        <Link to="/circles">
          <Icon name="circles" />
          {en.bar.circles}
        </Link>
      </div>
    </nav>
  )
}

/** While something loads, or when it can't be shown. Whoever is signed out signs in here, and stays where they were going. */
export function NotNow({ show, again }: { show: 'loading' | PageTrouble; again: () => void }) {
  if (show === 'loading') {
    return (
      <Page title={en.loading} className="middle">
        {null}
      </Page>
    )
  }
  if (show === 'signed_out') {
    return (
      <Page title={en.signIn.title}>
        <p className="soft">{en.signIn.text}</p>
        <SignInForm done={again} />
        <p className="small soft middle">{en.signIn.newHere}</p>
        <Link to="/sign-up" className="plain" data-step="sign-up.open">
          {en.signUp.open}
        </Link>
        <NeedHelp />
      </Page>
    )
  }
  const { title, text } = en.trouble[show]
  return (
    <Page title={title} {...(show === 'not_found' && { back: '/' })}>
      <p className="soft">{text}</p>
      {show !== 'not_found' && (
        <button className="big end" onClick={again}>
          {en.tryAgain}
        </button>
      )}
      <NeedHelp />
    </Page>
  )
}
