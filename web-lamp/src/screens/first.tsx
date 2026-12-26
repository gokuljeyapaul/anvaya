import { useRef } from 'react'
import { Link } from '../../../web-grey/src/router'
import { useLanguage } from '../copy'
import { NeedHelp } from '../parts/help'
import { Lit } from '../parts/lit'
import { Top, useTitle } from '../parts/page'
import { SignInForm } from '../parts/sign-in-form'
import { OnStage } from '../puppets/puppet'

/** What a stranger finds at our address. The teaser ends at this moon, and somebody has picked up. */
export function FirstScreen({ done }: { done: () => void }) {
  const [{ words: copy, langs }] = useLanguage()
  const top = useTitle(copy.first.title)
  const signIn = useRef<HTMLHeadingElement>(null)
  return (
    <main className="page">
      <header className="sky night first">
        <div className="heaven">
          <Top />
          <Lit label={copy.first.picture}>
            <OnStage figure="young" x={110} y={299} size={0.92} />
            <OnStage figure="grandmother" x={262} y={302} size={0.92} isTurned />
          </Lit>
        </div>
        <div className="stack">
          <h1 ref={top} tabIndex={-1} className="shout" lang={langs.first.title}>
            {copy.first.title}
          </h1>
          <p className="large">{copy.signIn.text}</p>
          <Link to="/sign-up" className="press" data-step="sign-up.open">
            {copy.start.title}
          </Link>
          <button
            className="press other to-sign-in"
            onClick={() => {
              signIn.current?.scrollIntoView()
              signIn.current?.focus({ preventScroll: true })
            }}
          >
            {copy.signIn.go}
          </button>
        </div>
      </header>
      <div className="ground">
        <div className="reads">
          <p className="large" lang={langs.first.what}>
            {copy.first.what}
          </p>
          <ol className="steps">
            {copy.sent.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <section className="stack roomy wide" aria-labelledby="sign-in">
            <h2 ref={signIn} id="sign-in" tabIndex={-1}>
              {copy.signIn.title}
            </h2>
            <SignInForm done={done} />
          </section>
          <NeedHelp />
        </div>
      </div>
    </main>
  )
}
