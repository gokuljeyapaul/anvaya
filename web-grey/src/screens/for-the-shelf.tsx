import type { ChildId, TurnId } from '@anvaya/shared'
import { useState } from 'react'
import { usePreview } from '../../../web/src/flows'
import type { PreviewState, PreviewTrouble } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { Field } from '../parts/fields'
import { NotNow, Page } from '../parts/page'
import { ShowOf } from '../parts/puppets'
import { PlayButton, SoundTrouble } from '../parts/sound'
import { Link } from '../router'

type Flow = ReturnType<typeof usePreview>[1]
type At<Show> = Extract<PreviewState, { show: Show }>

/** A parent looks at a story as their child would get it, and then puts it on the shelf. */
export function ForTheShelfScreen({ childId, turnId }: { childId: ChildId; turnId: TurnId }) {
  const [state, flow] = usePreview(childId, turnId)
  if (state.show === 'title') return <Title state={state} flow={flow} />
  if (state.show === 'preview') return <Preview state={state} flow={flow} />
  if (state.show === 'on_shelf') return <Done state={state} />
  return <NotNow show={state.show} again={() => void flow.open()} />
}

function Title({ state: { child, title, isBusy, gettingReady, trouble }, flow }: { state: At<'title'>; flow: Flow }) {
  const copy = useWords()
  const [typed, setTyped] = useState(title)
  const { name } = child
  return (
    <Page title={copy.shelf.title({ name })} back={`/children/${child.id}`}>
      <form
        className="col roomy"
        onSubmit={(event) => {
          event.preventDefault()
          void flow.look(typed)
        }}
      >
        <Field
          label={copy.shelf.name}
          hint={copy.shelf.nameHint({ name })}
          required
          autoComplete="off"
          maxLength={100}
          value={typed}
          change={setTyped}
          step="shelf.title"
        />
        <p role="status" className="small">
          {gettingReady && copy.shelf.gettingReady}
        </p>
        <Trouble why={trouble} />
        <button className="big" type="submit" disabled={isBusy} data-step="shelf.look">
          {isBusy ? copy.shelf.looking : copy.shelf.look}
        </button>
      </form>
    </Page>
  )
}

function Preview({ state, flow }: { state: At<'preview'>; flow: Flow }) {
  const [{ words: copy, langs }] = useLanguage()
  const { child, story, heard, sound, isBusy, trouble } = state
  return (
    <Page title={story.title} back={`/children/${child.id}`}>
      <p className="soft" lang={langs.shelf.exactly}>
        {copy.shelf.exactly({ name: child.name })}
      </p>
      <ShowOf story={story} sound={sound} />
      <div className="card">
        <div className="row">
          <span className="grow">{copy.shelf.from({ name: story.from })}</span>
          <PlayButton
            sound={sound}
            what="story"
            label={copy.shelf.play}
            play={() => void flow.play()}
            stop={flow.quiet}
            step="shelf.play"
          />
        </div>
      </div>
      <SoundTrouble sound={sound} />
      <Trouble why={trouble} />
      <button className="big" disabled={!heard || isBusy} onClick={() => void flow.put()} data-step="shelf.put">
        {isBusy ? copy.shelf.putting : copy.shelf.put}
      </button>
      <button className="plain" disabled={isBusy} onClick={flow.retitle} data-step="shelf.rename">
        {copy.shelf.rename}
      </button>
    </Page>
  )
}

function Trouble({ why }: { why: PreviewTrouble | null }) {
  const [{ words: copy, langs }] = useLanguage()
  return (
    <p role="alert" lang={why ? langs.shelf.trouble[why] : undefined}>
      {why && copy.shelf.trouble[why]}
    </p>
  )
}

function Done({ state: { child, title } }: { state: At<'on_shelf'> }) {
  const copy = useWords()
  const { name } = child
  return (
    <Page title={copy.shelf.done.title({ name })}>
      <p className="soft">{copy.shelf.done.text({ name, title })}</p>
      <Link to={`/children/${child.id}`} className="big end" data-step="shelf.back">
        {copy.shelf.done.back({ name })}
      </Link>
    </Page>
  )
}
