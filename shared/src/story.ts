import { z } from 'zod'
import { ACTIONS, OBJECTS, PEOPLE, PLACES } from './puppets'

export const Word = z.object({ text: z.string(), startMs: z.number().int().min(0), endMs: z.number().int().min(0) })
export const Transcript = z.object({ language: z.string(), words: z.array(Word) })
export type Transcript = z.infer<typeof Transcript>

/** One shadow-theatre scene. Unknown puppets are rejected. */
export const Scene = z.object({
  fromWord: z.number().int().min(0),
  toWord: z.number().int().min(0),
  quote: z.string().min(1),
  place: z.enum(PLACES).nullable(),
  people: z.array(z.enum(PEOPLE)).max(3),
  objects: z.array(z.enum(OBJECTS)).max(3),
  action: z.enum(ACTIONS),
  imagined: z.boolean(),
  missingWord: z.string().nullable(),
})
export type Scene = z.infer<typeof Scene>
