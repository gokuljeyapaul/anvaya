import { createContext, useContext, useEffect, useRef } from 'react'
import type { ReactNode, RefObject } from 'react'
import type { PageTrouble } from '../../../web/src/flows'
import { Link } from '../../../web-grey/src/router'
import { useLanguage, useWords } from '../copy'
import type { Figure } from '../puppets/cast'
import { Globe } from './globe'
import { NeedHelp } from './help'
import { Icon } from './icons'
import { LinkBeside } from './link-beside'
import { Family, Rise } from './lit'
import { SignInForm } from './sign-in-form'
import { isBackIn, useBackIn } from './back-in'

/** The address of a timeline, for the thing that was opened from it and stands beside it. */
export const BesideContext = createContext<string | null>(null)

/** A screen reader then says where they are, as it does for a new page. */
export function useTitle(title: string, isCovered = false): RefObject<HTMLHeadingElement | null> {
  const top = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (isCovered) return
    document.title = `${title} · Anvaya`
    top.current?.focus({ preventScroll: true })
  }, [title, isCovered])
  return top
}

export function Top({ back, corner }: { back?: string | undefined; corner?: ReactNode }) {
  const copy = useWords()
  return (
    <div className="top">
      {back === undefined ? (
        // Not a way home. Appa would lose what he is telling, and somebody else a code that is shown only once.
        <span className="home-sign">Anvaya</span>
      ) : (
        <Link to={back} className="back" aria-label={copy.back}>
          <Icon name="back" />
        </Link>
      )}
      <Globe />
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
  /** The same where there is room for a big picture, and nobody on a phone, where they are on the page already. */
  whoIfRoom?: Figure | undefined
  /** Everybody whom this page is about, instead of one of them. */
  family?: Figure[] | undefined
  /** At the top, beside the languages. */
  corner?: ReactNode
  /** Under the title, still in the night. */
  scene?: ReactNode
  /** What somebody asked, and on this page it was answered. */
  asked?: ReactNode
  /** Consent, trouble, and everything that is hard: only words. */
  quiet?: boolean
  /** What stays at the bottom. */
  foot?: ReactNode
  /** What was opened from the list on this page. It stands where the night was. Null while there could be something. */
  opened?: { from: string; it: ReactNode } | null
  children?: ReactNode
}

export function Page(props: PageProps) {
  const beside = useContext(BesideContext)
  return beside === null ? <WholePage {...props} /> : <Beside {...props} back={beside} />
}

/** The night with the title, and the day where one reads. One above the other, or side by side where there is room. */
function WholePage(props: PageProps) {
  const { quiet = false, foot, opened, children } = props
  return (
    <main className={`page ${quiet ? 'quiet' : ''} ${opened === undefined ? '' : 'of-many'}`}>
      <Night {...props} isCovered={Boolean(opened)} />
      {opened && <BesideContext value={opened.from}>{opened.it}</BesideContext>}
      <div className="ground">
        <div className="reads">{children}</div>
      </div>
      {!opened && foot}
    </main>
  )
}

function Night({ isCovered, ...props }: PageProps & { isCovered: boolean }) {
  const { title, heading = title, back, who, whoIfRoom, family, corner, scene, asked, quiet, foot } = props
  const top = useTitle(title, isCovered)
  if (isCovered) return null
  return (
    <header className={`sky night ${foot ? 'has-foot' : ''}`}>
      <Top back={back} corner={corner} />
      <div className={who ? 'beside' : 'alone'}>
        <div className="stack">
          <h1 ref={top} tabIndex={-1} className="title">
            {heading}
          </h1>
          {scene}
        </div>
        {family && <Family figures={family} />}
        {!quiet && !family && <Rise figure={who ?? whoIfRoom} isForRoom={who === undefined} />}
        {asked && <div className="under">{asked}</div>}
      </div>
    </header>
  )
}

/** The same thing, opened next to the thread that it hangs on. */
function Beside({ title, heading = title, back = '/', who, scene, asked, quiet = false, foot, children }: PageProps) {
  const copy = useWords()
  const top = useTitle(title)
  return (
    <section className={`opened ${quiet ? 'quiet' : ''}`} aria-label={title}>
      <header className="sky night">
        <LinkBeside to={back} className="back" aria-label={copy.back}>
          <Icon name="back" />
        </LinkBeside>
        <div className={who ? 'beside' : 'alone'}>
          <div className="stack">
            <h1 ref={top} tabIndex={-1} className="title">
              {heading}
            </h1>
            {scene}
          </div>
          {who && <Rise figure={who} />}
          {asked && <div className="under">{asked}</div>}
        </div>
      </header>
      <div className="ground">
        <div className="reads">{children}</div>
      </div>
      {foot}
    </section>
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

interface NotNowProps {
  show: 'loading' | 'gone' | PageTrouble
  again: () => void
}

/** While something loads, or when it can't be shown. Whoever is signed out signs in here, and stays where they were going. */
export function NotNow({ show, again }: NotNowProps) {
  const copy = useWords()
  useBackIn(show === 'signed_out', again)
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
        <SignInForm done={isBackIn} />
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

/**
 * The same for a list, while something that was opened from it stands beside it and has to stay: they may be typing there,
 * or listening. That one asks whoever is signed out to sign in, so the list only waits for it.
 */
export function ListNotNow({ show, again }: NotNowProps) {
  const [{ words: copy, langs }] = useLanguage()
  useBackIn(show === 'signed_out', again)
  if (show === 'signed_out') return null
  if (show === 'loading') return <p role="status">{copy.loading}</p>
  const isGone = show === 'gone'
  const { title, text } = isGone ? copy.calm.gone : copy.trouble[show]
  return (
    <>
      <h2 lang={isGone ? langs.calm.gone.title : undefined}>{title}</h2>
      <p lang={isGone ? langs.calm.gone.text : undefined}>{text}</p>
      {(show === 'offline' || show === 'failed') && (
        <button className="press" onClick={again}>
          {copy.tryAgain}
        </button>
      )}
      <NeedHelp />
    </>
  )
}
