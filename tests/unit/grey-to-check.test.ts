import { expect, it } from 'vitest'
import { sentencesOf } from '../../web/src/flows/words'
import { en } from '../../web-grey/src/copy/en'
import draft from '../../web-grey/src/copy/to-check/ta-IN.md?raw'

it('gives the reader every sentence that no machine translates, in the English of today', () => {
  const rows = draft.matchAll(/^\| `([^`]+)`\s*\| (.*?)\s*\| \S/gmu)
  const inDraft = Object.fromEntries([...rows].map(([, path = '', english]) => [path, english]))
  const forPeople = sentencesOf(en).filter(({ isForPeople }) => isForPeople)
  expect(inDraft).toEqual(Object.fromEntries(forPeople.map(({ path, text }) => [path, text])))
})
