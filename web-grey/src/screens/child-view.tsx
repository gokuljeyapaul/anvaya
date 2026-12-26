import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useChildView } from '../../../web/src/flows'
import type { ChildViewState } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { Field } from '../parts/fields'
import { Icon } from '../parts/icons'
import { ShowOf } from '../parts/puppets'
import { PlayButton, SoundTrouble } from '../parts/sound'

type Flow = ReturnType<typeof useChildView>[1]
type At<Show> = Extract<ChildViewState, { show: Show }>

/** All there is while a child holds the phone. No link leads away from here. */
export function ChildViewScreen() {
  const copy = useWords()
  const [state, flow] = useChildView()
  if (state.show === 'shelf') return <Shelf state={state} flow={flow} />
  if (state.show === 'story') return <Story state={state} flow={flow} />
  if (state.show === 'leaving') return <Leaving state={state} flow={flow} />
  if (state.show === 'good_night') return <GoodNight name={state.name} flow={flow} />
  if (state.show === 'loading' || state.show === 'left') return <Room title={copy.loading} />
  const { title, text } = copy.trouble[state.show === 'signed_out' ? 'failed' : state.show]
  return (
    <Room title={title}>
      <p className="soft">{text}</p>
      <button className="big" onClick={() => void flow.open()}>
        {copy.tryAgain}
      </button>
      <ForGrownUps flow={flow} />
    </Room>
  )
}

/** Without what every other page has: the way home, the help, the languages. */
function Room({ title, lang, children }: { title: string; lang?: string | undefined; children?: ReactNode }) {
  const top = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    document.title = `${title} · Anvaya`
    top.current?.focus({ preventScroll: true })
  }, [title])
  return (
    <main className="page childs">
      <h1 ref={top} tabIndex={-1} lang={lang}>
        {title}
      </h1>
      {children}
    </main>
  )
}

/** The time is over. Nothing here says so, or how to get more. */
function GoodNight({ name, flow }: { name: string; flow: Flow }) {
  const [{ words: copy, langs }] = useLanguage()
  const { title, text, adult } = copy.night
  return (
    <Room title={title({ name })} lang={langs.night.title}>
      <p className="soft" lang={langs.night.text} data-step="view.night">
        {text}
      </p>
      <button className="plain end" lang={langs.night.adult} onClick={() => void flow.leave()} data-step="view.leave">
        {adult}
      </button>
    </Room>
  )
}

function ForGrownUps({ flow }: { flow: Flow }) {
  const copy = useWords()
  return (
    <button className="plain end" onClick={() => void flow.leave()} data-step="view.leave">
      {copy.view.leave}
    </button>
  )
}

function Shelf({ state: { name, stories, failed, gettingReady }, flow }: { state: At<'shelf'>; flow: Flow }) {
  const copy = useWords()
  return (
    <Room title={copy.view.hello({ name })}>
      {stories.length === 0 && <p>{copy.view.empty}</p>}
      {stories.map(({ turnId, title, from }) => (
        <button
          key={turnId}
          className="book"
          aria-busy={turnId === gettingReady}
          onClick={() => void flow.look(turnId)}
          data-step="view.story"
        >
          <Icon name="play" />
          <span>
            <b>{title}</b>
            <br />
            {turnId === gettingReady ? copy.view.opening : from}
          </span>
        </button>
      ))}
      <p role="status" className="unseen">
        {gettingReady && copy.view.opening}
      </p>
      <p role="alert">{failed && copy.view.notOpened}</p>
      <ForGrownUps flow={flow} />
    </Room>
  )
}

function Story({ state: { story, sound }, flow }: { state: At<'story'>; flow: Flow }) {
  const copy = useWords()
  return (
    <Room title={story.title}>
      <ShowOf story={story} sound={sound} />
      <PlayButton
        sound={sound}
        what="story"
        label={copy.view.play}
        play={() => void flow.play()}
        stop={flow.quiet}
        step="view.play"
        round
      />
      <SoundTrouble sound={sound} />
      <button className="big quiet end" onClick={flow.back} data-step="view.back">
        {copy.view.toShelf}
      </button>
    </Room>
  )
}

function Leaving({ state: { canPasskey, isBusy, trouble }, flow }: { state: At<'leaving'>; flow: Flow }) {
  const copy = useWords()
  const [password, setPassword] = useState('')
  const { title, go, going, stay } = copy.view.leaving
  return (
    <Room title={title}>
      <form
        className="col roomy"
        onSubmit={(event) => {
          event.preventDefault()
          void flow.withPassword(password)
        }}
      >
        <Field
          label={copy.signIn.password}
          type="password"
          autoComplete="off"
          required
          value={password}
          change={setPassword}
          step="view.password"
        />
        <p role="alert">{trouble && copy.view.leaveTrouble[trouble]}</p>
        <button className="big" type="submit" disabled={isBusy} data-step="view.yes-leave">
          {isBusy ? going : go}
        </button>
      </form>
      {canPasskey && (
        <button
          className="big quiet"
          disabled={isBusy}
          onClick={() => void flow.withPasskey()}
          data-step="view.passkey"
        >
          {copy.signIn.passkey}
        </button>
      )}
      <button className="plain end" disabled={isBusy} onClick={flow.stay} data-step="view.stay">
        {stay}
      </button>
    </Room>
  )
}
