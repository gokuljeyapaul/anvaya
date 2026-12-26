import type { Language, PersonId, Tale } from '@anvaya/shared'
import { nameIn, useKept } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { languagesIn } from '../../../web-grey/src/languages'
import type { AloudProps } from '../screens/aloud'
import { Choice } from './fields'

/** In the reader's own language if it is told in that, and otherwise in the first one. */
const titleOf = ({ languages }: Tale, wanted: Language) =>
  languages.find(({ language }) => language === wanted) ?? languages[0]

/** Which tale, in which language, and in whose voice. */
export function ChooseTale({ page, flow }: AloudProps) {
  const [{ words: copy, tag }] = useLanguage()
  const { tales, me, doing } = page
  const [taleId, setTaleId] = useKept<string | null>('aloud.tale', null)
  const [language, setLanguage] = useKept('aloud.language', me.language)
  const [wanted, setWanted] = useKept<PersonId | null>('aloud.voice', null)
  const tale = tales.find(({ id }) => id === taleId)
  const told = tale && titleOf(tale, language)
  // It may have been taken back since they chose it.
  const voiceOf = page.voices.some(({ personId }) => personId === wanted) ? wanted : null
  return (
    <>
      <div role="group" aria-label={copy.aloud.tales} className="stack">
        <h2>{copy.aloud.tales}</h2>
        {tales.map((one) => {
          const shown = titleOf(one, language)
          return (
            <button
              key={one.id}
              className="option"
              aria-pressed={one.id === taleId}
              onClick={() => {
                setTaleId(one.id)
              }}
              data-step="aloud.tale"
            >
              <b lang={shown?.language}>{shown?.title}</b>
            </button>
          )
        })}
      </div>
      {tale && told && tale.languages.length > 1 && (
        <Choice
          label={copy.aloud.language}
          value={told.language}
          options={languagesIn(tag).filter(({ value }) => tale.languages.some((one) => one.language === value))}
          change={setLanguage}
          step="aloud.language"
        />
      )}
      {told && <ChooseVoice page={page} voiceOf={voiceOf} choose={setWanted} />}
      {tale && told && (
        <button
          className="press"
          disabled={doing.is === 'working'}
          onClick={() => void flow.ask({ taleId: tale.id, language: told.language, voiceOf })}
          data-step="aloud.ask"
        >
          {doing.is === 'working' ? copy.aloud.going : copy.aloud.go}
        </button>
      )}
    </>
  )
}

interface VoiceProps extends Pick<AloudProps, 'page'> {
  voiceOf: PersonId | null
  choose: (voiceOf: PersonId | null) => void
}

function ChooseVoice({ page: { voices, circle, me }, voiceOf, choose }: VoiceProps) {
  const [{ words: copy }] = useLanguage()
  const lent = voices.map((one) => ({
    id: one.personId,
    name: one.personId === me.id ? copy.aloud.you : (nameIn(circle.members, one) ?? copy.somebody),
  }))
  return (
    <div role="group" aria-label={copy.aloud.voice} className="stack">
      <h2>{copy.aloud.voice}</h2>
      <div className="choices">
        {[...lent, { id: null, name: copy.aloud.standard }].map(({ id, name }) => (
          <button
            key={id ?? 'standard'}
            className="choice"
            aria-pressed={voiceOf === id}
            onClick={() => {
              choose(id)
            }}
            data-step={id === null ? 'aloud.standard' : 'aloud.voice'}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  )
}
