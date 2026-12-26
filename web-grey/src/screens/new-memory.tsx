import { useEffect } from 'react'
import { isReadyToKeep, useNewMemory } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { Field } from '../parts/fields'
import { Page } from '../parts/page'
import { Picker } from '../parts/picker'
import { SeeSent, StillSending, useLeftWhileSending } from '../parts/sending'
import { SignInForm } from '../parts/sign-in-form'
import { WhenHappened } from '../parts/when-happened'
import { goTo } from '../router'

/** Something from long ago, or from today. It is theirs alone until they share it on its own page. */
export function NewMemoryScreen() {
  const [{ words: copy, langs }] = useLanguage()
  const [state, flow] = useNewMemory()
  useLeftWhileSending(state.show !== 'kept' && state.keeping, '/me/timeline')
  const kept = state.show === 'kept' ? state.memoryId : null
  useEffect(() => {
    if (kept !== null) goTo(`/memories/${kept}`, { instead: true })
  }, [kept])
  if (state.show === 'kept') return null
  const { title, words, happened, files, keeping, trouble } = state
  return (
    <Page title={copy.memory.title} back="/me/timeline">
      <Field
        label={copy.memory.name}
        placeholder={copy.memory.example}
        maxLength={200}
        value={title}
        change={flow.call}
        step="memory.title"
      />
      <label className="col tight">
        <span className="small soft">{copy.memory.words}</span>
        <textarea
          className="field"
          value={words}
          onChange={({ target }) => {
            flow.write(target.value)
          }}
          data-step="memory.words"
        />
        <span className="small soft">{copy.post.anyLanguage}</span>
      </label>
      <WhenHappened was={happened} change={flow.happenedIn} part="memory" label={copy.memory.when} />
      <Picker kind="picture" files={files} add={flow.add} remove={flow.remove} />
      <div className="col end">
        <p lang={langs.memory.forYou}>{copy.memory.forYou}</p>
        <p role="alert">{trouble && copy.post.trouble[trouble]}</p>
        {trouble === 'already_sent' && <SeeSent to="/me/timeline" />}
        {keeping && <StillSending />}
        {trouble === 'signed_out' && <SignInForm done={() => void flow.keep()} />}
        {trouble !== 'already_sent' && (
          <button
            className="big"
            disabled={!isReadyToKeep(state)}
            onClick={() => void flow.keep()}
            data-step="memory.keep"
          >
            {keeping ? copy.memory.keeping : copy.memory.keep}
          </button>
        )}
      </div>
    </Page>
  )
}
