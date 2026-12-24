import { Scene } from '@anvaya/shared'
import type { Transcript } from '@anvaya/shared'
import type { Direction } from '../integrations/ports'

const MOST_SCENES = 8
const MOST_PUPPETS = 3
const { place, people, objects, action, fromWord } = Scene.shape

/** Empty when no show should be offered. Nothing the model says is trusted: it is matched against his own words. */
export function scenesOf(words: Transcript['words'], direction: Direction): Scene[] {
  const suitable = ['memory', 'tale'].includes(direction.kind) && direction.mood === 'gentle'
  if (!suitable) return []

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
  const said = bare(words.slice(from.data, to.data + 1).map((word) => word.text))
  const quoted = bare(quote.split(/\s+/u))
  const matches = quoted.length > 0 && said.some((_, i) => quoted.every((word, j) => word === said[i + j]))
  return matches ? { fromWord: from.data, toWord: to.data, quote } : null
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
