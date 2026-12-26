import { useEffect, useState } from 'react'
import { countriesIn, useProfile } from '../../../web/src/flows'
import type { ProfileState } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { CheckNote } from '../parts/check-note'
import { Choice, Field, LanguageChoice } from '../parts/fields'
import { MayAi } from '../parts/may-ai'
import { NotNow, Page } from '../parts/page'
import { goTo, Link } from '../router'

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
    <Page title={copy.me.title} back="/" bar>
      <CheckNote
        check={state.me.check}
        about="me"
        what={{ kind: 'person', id: state.me.id }}
        again={() => void flow.open()}
      />
      <Fields state={state} flow={flow} />
      <AboutAi state={state} flow={flow} />
      <Link to="/children" className="big quiet" lang={langs.children.open} data-step="children.open">
        {copy.children.open}
      </Link>
      <Link to="/me/timeline" className="big quiet" data-step="timeline.open">
        {copy.time.open}
      </Link>
      <Link to="/me/voice" className="big quiet" data-step="voice.open">
        {copy.lend.open}
      </Link>
      <Link to="/me/ways-in" className="big quiet" data-step="me.ways-in">
        {copy.me.waysIn}
      </Link>
      <Link to="/me/reports" className="plain" lang={langs.reports.title} data-step="reports.open">
        {copy.reports.title}
      </Link>
      <Link to="/me/blocked" className="plain" lang={langs.blocking.title} data-step="blocking.open">
        {copy.blocking.title}
      </Link>
      <button className="plain" disabled={isBusy} onClick={() => void flow.signOut()} data-step="me.sign-out">
        {copy.me.signOut}
      </button>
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
    <div role="group" aria-labelledby="sure-about-ai" className="card" lang={langs.me.aiSure.title}>
      <b id="sure-about-ai">{title}</b>
      <p>{goes}</p>
      <p>{stays}</p>
      <button
        className="big"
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
        className="plain"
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
      className="col roomy"
      onSubmit={(event) => {
        event.preventDefault()
        void flow.save({ name, language, cityName, country })
      }}
    >
      <Field label={copy.me.name} autoComplete="name" required value={name} change={setName} step="me.name" />
      <LanguageChoice label={copy.me.language} value={language} change={setLanguage} step="me.language" />
      <div className="col">
        <Field label={copy.me.city} value={cityName} change={setCityName} maxLength={100} step="me.city" />
        <Choice label={copy.me.country} value={country} options={countries} change={setCountry} step="me.country" />
        <span className="small soft">{copy.me.cityHint}</span>
      </div>
      <p role="alert">{trouble && copy.me.trouble[trouble]}</p>
      <p role="status" data-step="me.saved">
        {doing === 'saved' && copy.me.saved}
      </p>
      <button className="big" type="submit" disabled={doing === 'working'} data-step="me.save">
        {doing === 'working' ? copy.me.saving : copy.me.save}
      </button>
    </form>
  )
}
