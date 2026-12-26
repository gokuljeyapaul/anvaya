import { useEffect, useRef } from 'react'
import type { ReactNode, RefObject } from 'react'
import type { PageTrouble } from '../../../web/src/flows'
import { Link } from '../../../web-grey/src/router'
import { useLanguage, useWords } from '../copy'
import type { Figure } from '../puppets/cast'
import { NeedHelp } from './help'
import { Icon } from './icons'
import { Rise } from './lit'
import { SignInForm } from './sign-in-form'

/** A screen reader then says where they are, as it does for a new page. */
export function useTitle(title: string): RefObject<HTMLHeadingElement | null> {
  const top = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    document.title = `${title} · Anvaya`
    top.current?.focus({ preventScroll: true })
  }, [title])
  return top
}

export function Top({ back, corner }: { back?: string | undefined; corner?: ReactNode }) {
  const copy = useWords()
  return (
    <div className="top">
      {back === undefined ? (
        <Link to="/" className="home-sign">
          Anvaya
        </Link>
      ) : (
        <Link to={back} className="back" aria-label={copy.back}>
          <Icon name="back" />
        </Link>
      )}
      {corner}
    </div>
  )
}

interface PageProps {
  title: string
  /** For somebody who can't see the title. The same when left out. */
  heading?: ReactNode
  back?: string
  /** Whom this page is about. They rise beside the title, and are left out where nobody should smile. */
  who?: Figure | undefined
  /** Under the title, still in the night. */
  scene?: ReactNode
  /** Consent, trouble, and everything that is hard: only words, and the title on paper. */
  quiet?: boolean
  /** What stays at the bottom. */
  foot?: ReactNode
  children?: ReactNode
}

export function Page({ title, heading = title, back, who, scene, quiet = false, foot, children }: PageProps) {
  const top = useTitle(title)
  const shown = (
    <h1 ref={top} tabIndex={-1} className={quiet ? '' : 'title'}>
      {heading}
    </h1>
  )
  return (
    <main className="page">
      <header className={`sky night ${quiet ? 'quiet' : ''}`}>
        <Top back={back} />
        {!quiet && (
          <div className={who ? 'beside' : 'stack'}>
            <div className="stack">
              {shown}
              {scene}
            </div>
            {who && <Rise figure={who} />}
          </div>
        )}
      </header>
      <div className={`ground ${quiet ? 'quiet' : ''}`}>
        {quiet && shown}
        {children}
      </div>
      {foot}
    </main>
  )
}

/** They were looking at it, and somebody took it away. Nothing went wrong, and nobody says who did it. */
function Gone() {
  const [{ words: copy, langs }] = useLanguage()
  const { title, text } = copy.calm.gone
  return (
    <Page title={title} heading={<span lang={langs.calm.gone.title}>{title}</span>} quiet>
      <p lang={langs.calm.gone.text} data-step="calm.gone">
        {text}
      </p>
      <Link to="/" className="press">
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
      <Page title={copy.loading} quiet>
        {null}
      </Page>
    )
  }
  if (show === 'signed_out') {
    return (
      <Page title={copy.signIn.title}>
        <p>{copy.signIn.text}</p>
        <SignInForm done={again} />
        <p className="soft">{copy.signIn.newHere}</p>
        <Link to="/sign-up" className="press other" data-step="sign-up.open">
          {copy.signUp.open}
        </Link>
        <NeedHelp />
      </Page>
    )
  }
  if (show === 'gone') return <Gone />
  const { title, text } = copy.trouble[show]
  return (
    <Page title={title} quiet {...(show === 'not_found' && { back: '/' })}>
      <p>{text}</p>
      {show !== 'not_found' && (
        <button className="press" onClick={again}>
          {copy.tryAgain}
        </button>
      )}
      <NeedHelp />
    </Page>
  )
}
