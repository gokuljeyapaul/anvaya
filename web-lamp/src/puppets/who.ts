import type { Member, Named } from '@anvaya/shared'
import type { Figure } from './cast'

/**
 * Only from what somebody calls them, never from a name. A word that means one person here and another there, such as
 * Dada or Nana, isn't in it: a puppet that says too little is better than a wrong one.
 */
const CALLED: [Figure, string][] = [
  ['grandfather', 'thatha thaatha thattha tatha ajoba ajja muthachan appuppan grandpa grandfather grandad தாத்தா తాత'],
  ['grandmother', 'paati patti ammamma ammumma ajji aaji dadi naani grandma grandmother granny பாட்டி दादी अम्मम्मा'],
  ['father', 'appa nanna acha achan papa daddy dad father அப்பா पापा నాన్న'],
  ['mother', 'amma aai maa mummy mum mom mother அம்மா माँ मां अम्मा అమ్మ'],
]
const FIGURES = new Map(CALLED.flatMap(([figure, words]) => words.split(' ').map((word) => [word, figure] as const)))

/** Those of whom we know nothing else. */
const ANYBODY: Figure[] = ['young', 'wrapped']

export function figureOf({ id, callName }: { id: string; callName: string | null }): Figure {
  const words = (callName ?? '').normalize('NFC').toLowerCase().split(/\s+/u)
  const known = words.map((word) => FIGURES.get(word)).find((figure) => figure !== undefined)
  if (known) return known
  const sum = Array.from(id, (letter) => letter.codePointAt(0) ?? 0).reduce((all, one) => all + one, 0)
  return ANYBODY[sum % ANYBODY.length] ?? 'young'
}

/** News says one word for somebody, which is their name when nobody calls them anything. So it is never looked at. */
export function figureFrom(members: Pick<Member, 'id' | 'callName'>[], { personId }: Pick<Named, 'personId'>): Figure {
  const member = members.find(({ id }) => id === personId)
  return figureOf({ id: personId, callName: member?.callName ?? null })
}
