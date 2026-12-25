import { z } from 'zod'
import { endpoints } from '../endpoint'
import { CircleId, LetterDraftId, LetterId, PersonId } from '../ids'
import { Envelope, Letter, LetterDraft, LetterTranslation } from '../letter'
import { Language, Timestamp } from '../models'
import { Done, MediaIds, member, Paging, signedIn, Text } from './parts'

const One = z.object({ letterId: LetterId })

/** At once, by post, or at a moment they choose. */
const SendAs = z.union([z.literal('now'), z.literal('post'), z.object({ at: Timestamp })])

export const letters = endpoints({
  /** By post it needs to know where everyone lives, or else it says whose city is missing: `city_needed`. */
  sendLetter: {
    method: 'POST',
    path: '/circles/:circleId/letters',
    summary: 'Send a letter to one person, or to everyone in a circle',
    tag: 'Letters',
    statuses: [201],
    made: { at: '/letters/:letterId', from: 'id' },
    access: member('send_letter', 'circle'),
    input: z
      .object({
        circleId: CircleId,
        to: z.union([z.literal('everyone'), z.object({ personId: PersonId })]),
        text: Text,
        mediaIds: MediaIds,
        sendAs: SendAs,
        /** Gone once the letter is sent. Its pages always go along, and a recording only when it is in `mediaIds`. */
        draftId: LetterDraftId.optional(),
      })
      .refine(({ text, mediaIds, draftId }) => text !== null || mediaIds.length > 0 || draftId !== undefined),
    output: Letter,
  },
  /** Sent and received, the newest first. What is still coming is only on the first page. */
  seeLetters: {
    method: 'GET',
    path: '/letters',
    summary: 'See your letters, sent and received',
    tag: 'Letters',
    statuses: [200],
    access: signedIn,
    input: Paging,
    output: z.object({ onTheWay: z.array(Envelope), items: z.array(Letter), next: z.string().nullable() }),
  },
  seeLetter: {
    method: 'GET',
    path: '/letters/:letterId',
    summary: 'See one letter',
    tag: 'Letters',
    statuses: [200],
    access: member('see_letter', 'letter'),
    input: One,
    output: Letter,
  },
  /** For its sender, until it lands for anybody. Then there never was a letter. */
  takeBackLetter: {
    method: 'DELETE',
    path: '/letters/:letterId',
    summary: 'Take a letter back before it lands',
    tag: 'Letters',
    statuses: [204],
    access: member('take_back_letter', 'letter'),
    input: One,
    output: Done,
  },
  /** From their own side only. Its sender can't while it is on its way: they take it back instead. */
  removeLetter: {
    method: 'DELETE',
    path: '/letters/:letterId/copy',
    summary: 'Remove your own copy of a letter',
    tag: 'Letters',
    statuses: [204],
    access: member('see_letter', 'letter'),
    input: One,
    output: Done,
  },
  /**
   * Asks for it, or says how it is going. Asking again never pays again. For its sender too, so they can read it while
   * they can still take the letter back.
   */
  readLetterIn: {
    method: 'POST',
    path: '/letters/:letterId/translations',
    summary: 'Ask for a letter in another language, or how that is going',
    tag: 'Letters',
    statuses: [202, 200],
    access: member('see_letter', 'letter'),
    input: z.object({ letterId: LetterId, language: Language }),
    output: LetterTranslation,
  },
  /** One recording, or the pictures of its pages in order. Without a language, it is the writer's own. Sends nothing. */
  startLetterDraft: {
    method: 'POST',
    path: '/letter-drafts',
    summary: 'Turn a recording or handwritten pages into text for a letter',
    tag: 'Letters',
    statuses: [202, 200],
    made: { at: '/letter-drafts/:draftId', from: 'id' },
    access: signedIn,
    input: z.object({ mediaIds: MediaIds.min(1), language: Language.optional() }),
    output: LetterDraft,
  },
  /** For whoever wrote it, until it is sent or a day has gone by. */
  seeLetterDraft: {
    method: 'GET',
    path: '/letter-drafts/:draftId',
    summary: 'See how a draft is going, and what it says',
    tag: 'Letters',
    statuses: [200],
    access: { who: 'member', action: 'see_letter_draft', thing: 'letter_draft', param: 'draftId' },
    input: z.object({ draftId: LetterDraftId }),
    output: LetterDraft,
  },
})
