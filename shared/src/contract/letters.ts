import { z } from 'zod'
import { endpoints } from '../endpoint'
import { CircleId, LetterId, PersonId } from '../ids'
import { Envelope, Letter } from '../letter'
import { Timestamp } from '../models'
import { Done, MediaIds, member, Paging, signedIn, Text } from './parts'

const One = z.object({ letterId: LetterId })

/** At once, by post, or at a moment they choose. */
const SendAs = z.union([z.literal('now'), z.literal('post'), z.object({ at: Timestamp })])

export const letters = endpoints({
  /** By post it needs to know where everyone lives, or else it says whose city is missing: `city_needed`. */
  sendLetter: {
    method: 'POST',
    path: '/circles/:circleId/letters',
    access: member('send_letter', 'circle'),
    input: z
      .object({
        circleId: CircleId,
        to: z.union([z.literal('everyone'), z.object({ personId: PersonId })]),
        text: Text,
        mediaIds: MediaIds,
        sendAs: SendAs,
      })
      .refine(({ text, mediaIds }) => text !== null || mediaIds.length > 0),
    output: Letter,
  },
  /** Sent and received, the newest first. What is still coming is only on the first page. */
  seeLetters: {
    method: 'GET',
    path: '/letters',
    access: signedIn,
    input: Paging,
    output: z.object({ onTheWay: z.array(Envelope), items: z.array(Letter), next: z.string().nullable() }),
  },
  seeLetter: {
    method: 'GET',
    path: '/letters/:letterId',
    access: member('see_letter', 'letter'),
    input: One,
    output: Letter,
  },
  /** For its sender, until it lands for anybody. Then there never was a letter. */
  takeBackLetter: {
    method: 'DELETE',
    path: '/letters/:letterId',
    access: member('take_back_letter', 'letter'),
    input: One,
    output: Done,
  },
  /** From their own side only. Its sender can't while it is on its way: they take it back instead. */
  removeLetter: {
    method: 'DELETE',
    path: '/letters/:letterId/copy',
    access: member('see_letter', 'letter'),
    input: One,
    output: Done,
  },
})
