import type { Member, PersonId } from '@anvaya/shared'
import type { CirclePage } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { WrongTag } from './something-wrong'
import { Sure } from './sure'

interface SomebodysTagProps {
  one: Member
  isCore: boolean
  tagOff: CirclePage['tagOff']
  takeOff: (personId: PersonId) => void
}

/** Something is wrong with what somebody is called here: anybody reports it, and whoever runs the circle takes it off. */
export function SomebodysTag({ one: { id, name, callName, tag }, isCore, tagOff, takeOff }: SomebodysTagProps) {
  const [{ words: copy, langs }] = useLanguage()
  const words = copy.tag.takeOff
  const did = tagOff?.personId === id ? tagOff.is : null
  return (
    <>
      {tag && <WrongTag tag={tag} />}
      {tag && isCore && (
        <Sure
          open={words.open}
          title={words.title({ name: callName ?? name })}
          text={words.text}
          yes={words.yes}
          no={words.no}
          lang={langs.tag.takeOff.text}
          isWorking={did === 'working'}
          act={() => {
            takeOff(id)
          }}
          steps={{ open: 'tag.take-off', yes: 'tag.yes-take-off' }}
        />
      )}
      <p role="status" lang={langs.tag.takeOff.text}>
        {did && did !== 'working' && { done: words.done, ...words.trouble }[did]}
      </p>
    </>
  )
}
