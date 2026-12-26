import { useEffect, useState } from 'react'
import { countriesIn, useProfile } from '../../../web/src/flows'
import type { ProfileState } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { CheckNote } from '../parts/check-note'
import { Choice, Field, LanguageChoice } from '../parts/fields'
import { NeedHelp } from '../parts/help'
import { MayAi } from '../parts/may-ai'
import { NotNow, Page } from '../parts/page'
import { figureOf } from '../puppets/who'
import { goTo, Link } from '../../../web-grey/src/router'

type Flow = ReturnType<typeof useProfile>[1]
type Mine = Extract<ProfileState, { show: 'profile' }>

/** Somebody's own page. */
export function MeScreen() {
  const [{ words: copy, langs }] = useLanguage()
  const [state, flow] = useProfile()
  const hasLeft = state.show === 'left'
  useEffect(() => {
    if (hasLeft) goTo('/', { instead: true })
  }, [hasLeft])
  if (state.show === 'left') return null
  if (state.show !== 'profile') return <NotNow show={state.show} again={() => void flow.open()} />
  const isBusy = state.doing === 'working'
  return (
    <Page
      title={copy.me.title}
      back="/"
      who={figureOf({ id: state.me.id, callName: null })}
      scene={<p className="large">{state.me.name}</p>}
    >
      <CheckNote
        check={state.me.check}
        about="me"
        what={{ kind: 'person', id: state.me.id }}
        again={() => void flow.open()}
      />
      <div className="stack roomy">
        <nav className="places" aria-label={copy.me.title}>
          <Link to="/children" className="sign" lang={langs.children.open} data-step="children.open">
            {copy.children.open}
          </Link>
          <Link to="/me/timeline" className="sign" data-step="timeline.open">
            {copy.time.open}
          </Link>
          <Link to="/me/voice" className="sign" data-step="voice.open">
            {copy.lend.open}
          </Link>
          <Link to="/me/ways-in" className="sign" data-step="me.ways-in">
            {copy.me.waysIn}
          </Link>
        </nav>
        <AboutAi state={state} flow={flow} />
        <div className="also">
          <Link to="/me/reports" className="word" lang={langs.reports.title} data-step="reports.open">
            {copy.reports.title}
          </Link>
          <Link to="/me/blocked" className="word" lang={langs.blocking.title} data-step="blocking.open">
            {copy.blocking.title}
          </Link>
          <button className="word" disabled={isBusy} onClick={() => void flow.signOut()} data-step="me.sign-out">
            {copy.me.signOut}
          </button>
        </div>
      </div>
      <div className="stack roomy aside">
        <Fields state={state} flow={flow} />
        <NeedHelp />
      </div>
    </Page>
  )
}

/** A no after a yes deletes something, so it is asked once more. */
function AboutAi({ state: { aiAllowed, doing }, flow }: { state: Mine; flow: Flow }) {
  const [{ words: copy, langs }] = useLanguage()
  const [isAsking, setIsAsking] = useState(false)
  if (!isAsking || aiAllowed !== true) {
    return (
      <MayAi
        allowed={aiAllowed}
        choose={(allowed) => {
          if (aiAllowed === true && !allowed) setIsAsking(true)
          else if (allowed !== aiAllowed) void flow.allowAi(allowed)
        }}
        part="me"
      />
    )
  }
  const { title, goes, stays, yes, no } = copy.me.aiSure
  return (
    <div role="group" aria-labelledby="sure-about-ai" className="plainly" lang={langs.me.aiSure.title}>
      <b id="sure-about-ai">{title}</b>
      <p>{goes}</p>
      <p>{stays}</p>
      <button
        className="press"
        disabled={doing === 'working'}
        onClick={() => {
          void flow.allowAi(false).then(() => {
            setIsAsking(false)
          })
        }}
        data-step="me.ai-yes-no"
      >
        {yes}
      </button>
      <button
        className="word"
        onClick={() => {
          setIsAsking(false)
        }}
        data-step="me.ai-keep"
      >
        {no}
      </button>
    </div>
  )
}

function Fields({ state: { me, doing, trouble }, flow }: { state: Mine; flow: Flow }) {
  const [{ words: copy, language: app }] = useLanguage()
  const countries = [
    { value: '', name: copy.me.noCountry },
    ...countriesIn(app).map(({ code, name }) => ({ value: code, name })),
  ]
  const [name, setName] = useState(me.name)
  const [language, setLanguage] = useState(me.language)
  const [cityName, setCityName] = useState(me.city?.name ?? '')
  const [country, setCountry] = useState(me.city?.country ?? '')
  return (
    <form
      className="stack roomy"
      onSubmit={(event) => {
        event.preventDefault()
        void flow.save({ name, language, cityName, country })
      }}
    >
      <Field label={copy.me.name} autoComplete="name" required value={name} change={setName} step="me.name" />
      <LanguageChoice label={copy.me.language} value={language} change={setLanguage} step="me.language" />
      <div className="stack">
        <Field label={copy.me.city} value={cityName} change={setCityName} maxLength={100} step="me.city" />
        <Choice label={copy.me.country} value={country} options={countries} change={setCountry} step="me.country" />
        <span className="small soft">{copy.me.cityHint}</span>
      </div>
      <p role="alert">{trouble && copy.me.trouble[trouble]}</p>
      <p role="status" data-step="me.saved">
        {doing === 'saved' && copy.me.saved}
      </p>
      <button className="press" type="submit" disabled={doing === 'working'} data-step="me.save">
        {doing === 'working' ? copy.me.saving : copy.me.save}
      </button>
    </form>
  )
}
