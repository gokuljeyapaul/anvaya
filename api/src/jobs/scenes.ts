import { Scene } from '@anvaya/shared'
import type { Transcript } from '@anvaya/shared'
import type { Direction, Judgement } from '../integrations/ports'
import { textOf } from './lines'

const MOST_SCENES = 8
const MOST_PUPPETS = 3
/** A model may write one word in this many the textbook way. A shorter quote must match exactly. */
const WORDS_PER_TIDIED = 4
/** In shorter words, one different letter often makes a different word. */
const SHORTEST_TIDIED = 4
/** How much of the longer word must begin the same. */
const SAME_START = 0.4
const { place, people, objects, action, fromWord } = Scene.shape

/** Decided from the judgement alone, before anyone pays for scenes. */
export function canBeAShow({ kind, mood }: Judgement): boolean {
  return ['memory', 'tale'].includes(kind) && mood === 'gentle'
}

/** Nothing the model says is trusted: it is matched against his own words. */
export function scenesOf(words: Transcript['words'], direction: Direction): Scene[] {
  const good = direction.scenes
    .map((scene) => checkScene(words, scene))
    .filter((scene) => scene !== null)
    .toSorted((a, b) => a.fromWord - b.fromWord)
  const scenes: Scene[] = []
  for (const scene of good) if (scene.fromWord > (scenes.at(-1)?.toWord ?? -1)) scenes.push(scene)
  return scenes.slice(0, MOST_SCENES)
}

/** Null when it isn't based on his words, or there is nothing to show. */
function checkScene(words: Transcript['words'], proposed: unknown): Scene | null {
  if (typeof proposed !== 'object' || proposed === null) return null
  const scene = new Map<string, unknown>(Object.entries(proposed))
  const range = rangeOf(words, scene)
  const does = action.safeParse(scene.get('action'))
  if (!range || !does.success) return null

  const checked: Scene = {
    ...range,
    place: place.catch(null).parse(scene.get('place') ?? null),
    people: puppets(people.element, scene.get('people')),
    objects: puppets(objects.element, scene.get('objects')),
    action: does.data,
    imagined: scene.get('imagined') === true,
    missingWord: spokenWord(words.slice(range.fromWord, range.toWord + 1), scene.get('missingWord')),
  }
  const empty = !checked.place && !checked.missingWord && checked.people.length + checked.objects.length === 0
  return empty ? null : checked
}

function rangeOf(
  words: Transcript['words'],
  scene: ReadonlyMap<string, unknown>,
): Pick<Scene, 'fromWord' | 'toWord' | 'quote'> | null {
  const from = fromWord.safeParse(scene.get('fromWord'))
  const to = fromWord.safeParse(scene.get('toWord'))
  const quote = scene.get('quote')
  if (!from.success || !to.success || typeof quote !== 'string') return null
  if (to.data < from.data || to.data >= words.length) return null
  const range = words.slice(from.data, to.data + 1)
  if (!isQuoted(bare(range.map((word) => word.text)), bare(quote.split(/\s+/u)))) return null
  // His own words, never the model's.
  return { fromWord: from.data, toWord: to.data, quote: textOf(range) }
}

/** Whether the quote is a run of the words he said, give or take a tidied spelling. */
function isQuoted(said: string[], quoted: string[]): boolean {
  const mayTidy = Math.floor(quoted.length / WORDS_PER_TIDIED)
  const matchesAt = (start: number) => {
    const spoken = said.slice(start, start + quoted.length)
    const changed = spoken.filter((word, i) => word !== quoted[i])
    return changed.length <= mayTidy && spoken.every((word, i) => word === quoted[i] || isTidied(word, quoted[i] ?? ''))
  }
  return quoted.length > 0 && said.some((_, start) => start + quoted.length <= said.length && matchesAt(start))
}

/** Tidying changes how a word ends. A different word begins differently, even when the endings are the same. */
function isTidied(said: string, written: string): boolean {
  const [a, b] = [lettersOf(said), lettersOf(written)]
  if (Math.min(a.length, b.length) < SHORTEST_TIDIED) return false
  const firstChange = a.findIndex((letter, i) => letter !== b[i])
  const same = firstChange === -1 ? a.length : firstChange
  return same >= SAME_START * Math.max(a.length, b.length)
}

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

/** Letters as a reader sees them, so a Tamil letter and its vowel sign count as one. */
function lettersOf(word: string): string[] {
  return Array.from(segmenter.segment(word), ({ segment }) => segment)
}

/** Only puppets we have, each once. */
function puppets<P extends string>(set: { options: readonly P[] }, proposed: unknown): P[] {
  if (!Array.isArray(proposed)) return []
  const known = proposed
    .map((name) => set.options.find((option) => option === name))
    .filter((name) => name !== undefined)
  return [...new Set(known)].slice(0, MOST_PUPPETS)
}

/** A word shown on screen must be one he said in this scene. */
function spokenWord(words: Transcript['words'], proposed: unknown): string | null {
  if (typeof proposed !== 'string') return null
  const [word] = bare([proposed])
  return word !== undefined && bare(words.map(({ text }) => text)).includes(word) ? word : null
}

/** Words without their punctuation, so "போச்சு." and "போச்சு" are the same word. */
function bare(words: string[]): string[] {
  return words.map((word) => word.normalize('NFC').replaceAll(/^\p{P}+|\p{P}+$/gu, '')).filter((word) => word !== '')
}
