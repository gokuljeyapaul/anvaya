import type { ChildId, Member, MemberTag, NewTag, PersonId, What } from '@anvaya/shared'
import type { NamedChild } from '../../../web/src/flows'
import { useWords } from '../copy'
import type { Said } from '../copy'
import { Choice, Field } from './fields'

/** As in "Dad of Kuttima". */
export function tagOf(tag: MemberTag, copy: Said): string {
  if ('words' in tag) return tag.words
  const name = tag.of?.name
  const what = copy.tag.whats[tag.what]
  if (!name) return what
  return tag.what === 'other' ? copy.tag.close({ name }) : copy.tag.of({ what, name })
}

export interface TagTyped {
  what: What | 'own' | ''
  /** `member:` or `child:` and an id. */
  whose: string
  words: string
}
export const NO_TAG: TagTyped = { what: '', whose: '', words: '' }

/** Undefined while nothing is chosen. */
export function tagFrom({ what, whose, words }: TagTyped): NewTag | undefined {
  if (what === '') return undefined
  if (what === 'own') return { words }
  const [kind, id] = whose.split(':')
  if (id === undefined) return { of: null, what }
  return { of: kind === 'child' ? { kind, id: id as ChildId } : { kind: 'member', id: id as PersonId }, what }
}

/** Their child whom nobody knows there yet, so no tag can name them. */
export const unknownIn = ({ what, whose }: TagTyped, named: NamedChild[]) =>
  what === '' || what === 'own'
    ? undefined
    : named.find(({ id, isKnownHere }) => !isKnownHere && whose === `child:${id}`)

interface TagFieldsProps {
  tag: TagTyped
  change: (tag: TagTyped) => void
  label: string
  others: Member[]
  /** Children that they can be somebody of. */
  named?: NamedChild[]
}

/** What somebody is there, and of whom. Or a few words of their own. */
export function TagFields({ tag, change, label, others, named = [] }: TagFieldsProps) {
  const copy = useWords()
  const { whats, choose, own } = copy.tag
  const kinds = (Object.keys(whats) as What[]).filter((what) => what !== 'other')
  const options: { value: TagTyped['what']; name: string }[] = [
    { value: '', name: choose },
    ...kinds.map((value) => ({ value, name: whats[value] })),
    { value: 'own', name: own },
  ]
  return (
    <div className="stack">
      <Choice
        label={label}
        value={tag.what}
        options={options}
        change={(what) => {
          change({ ...tag, what })
        }}
        step="tag.what"
      />
      {tag.what === 'own' && (
        <Field
          label={copy.tag.words}
          value={tag.words}
          maxLength={40}
          autoComplete="off"
          change={(words) => {
            change({ ...tag, words })
          }}
          step="tag.words"
        />
      )}
      {tag.what !== 'own' && tag.what !== '' && <Whose tag={tag} change={change} others={others} named={named} />}
    </div>
  )
}

function Whose({ tag, change, others, named }: Required<Omit<TagFieldsProps, 'label'>>) {
  const copy = useWords()
  const options = [
    { value: '', name: copy.tag.nobody },
    ...others.map(({ id, name, callName }) => ({ value: `member:${id}`, name: callName ?? name })),
    ...named.map(({ id, name }) => ({ value: `child:${id}`, name })),
  ]
  return (
    <>
      <Choice
        label={copy.tag.whose}
        value={tag.whose}
        options={options}
        change={(whose) => {
          change({ ...tag, whose })
        }}
        step="tag.whose"
      />
    </>
  )
}
