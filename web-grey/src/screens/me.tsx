import { useEffect, useState } from 'react'
import { countriesIn, useProfile } from '../../../web/src/flows'
import type { ProfileState } from '../../../web/src/flows'
import { en } from '../copy/en'
import { CheckNote } from '../parts/check-note'
import { Choice, Field, LanguageChoice } from '../parts/fields'
import { MayAi } from '../parts/may-ai'
import { NotNow, Page } from '../parts/page'
import { goTo, Link } from '../router'

type Flow = ReturnType<typeof useProfile>[1]
type Mine = Extract<ProfileState, { show: 'profile' }>

/** Somebody's own page. */
export function MeScreen() {
  const [state, flow] = useProfile()
  const hasLeft = state.show === 'left'
  useEffect(() => {
    if (hasLeft) goTo('/', { instead: true })
  }, [hasLeft])
  if (state.show === 'left') return null
  if (state.show !== 'profile') return <NotNow show={state.show} again={() => void flow.open()} />
  const isBusy = state.doing === 'working'
  return (
    <Page title={en.me.title} back="/" bar>
      <CheckNote check={state.me.check} words={en.me.check} />
      <Fields state={state} flow={flow} />
      <AboutAi state={state} flow={flow} />
      <Link to="/me/ways-in" className="big quiet" data-step="me.ways-in">
        {en.me.waysIn}
      </Link>
      <button className="plain" disabled={isBusy} onClick={() => void flow.signOut()} data-step="me.sign-out">
        {en.me.signOut}
      </button>
    </Page>
  )
}

/** A no after a yes deletes something, so it is asked once more. */
function AboutAi({ state: { aiAllowed, doing }, flow }: { state: Mine; flow: Flow }) {
  const [isAsking, setIsAsking] = useState(false)
  if (!isAsking || aiAllowed !== true) {
    return (
      <MayAi
        title={en.me.ai}
        note={en.me.aiNote}
        allowed={aiAllowed}
        choose={(allowed) => {
          if (aiAllowed === true && !allowed) setIsAsking(true)
          else if (allowed !== aiAllowed) void flow.allowAi(allowed)
        }}
        part="me"
      />
    )
  }
  const { title, goes, stays, yes, no } = en.me.aiSure
  return (
    <div role="group" aria-labelledby="sure-about-ai" className="card">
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

const COUNTRIES = [
  { value: '', name: en.me.noCountry },
  ...countriesIn('en-IN').map(({ code, name }) => ({ value: code, name })),
]

function Fields({ state: { me, doing, trouble }, flow }: { state: Mine; flow: Flow }) {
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
      <Field label={en.me.name} autoComplete="name" required value={name} change={setName} step="me.name" />
      <LanguageChoice label={en.me.language} value={language} change={setLanguage} step="me.language" />
      <div className="col">
        <Field label={en.me.city} value={cityName} change={setCityName} maxLength={100} step="me.city" />
        <Choice label={en.me.country} value={country} options={COUNTRIES} change={setCountry} step="me.country" />
        <span className="small soft">{en.me.cityHint}</span>
      </div>
      <p role="alert">{trouble && en.me.trouble[trouble]}</p>
      <p role="status" data-step="me.saved">
        {doing === 'saved' && en.me.saved}
      </p>
      <button className="big" type="submit" disabled={doing === 'working'} data-step="me.save">
        {doing === 'working' ? en.me.saving : en.me.save}
      </button>
    </form>
  )
}
