import { z } from 'zod'
import { PersonId } from './ids'

/** Every way a request can fail, with its HTTP status. The interface chooses the words. */
export const ERROR_STATUS = {
  invalid_request: 400,
  // The one somebody chooses. Letters outside English take more room, so counting them isn't enough.
  password_too_long: 400,
  sign_in_required: 401,
  wrong_credentials: 401,
  wrong_origin: 403,
  // Whoever wrote or said it has not allowed AI.
  ai_not_allowed: 403,
  // This phone is in a child's hand, until their adult proves who they are.
  child_view_open: 403,
  // not_found is also used when something exists but isn't yours, so its existence stays private.
  not_found: 404,
  method_not_allowed: 405,
  // The circle has to change first, then the same request can work.
  circle_full: 409,
  // They are in as many circles as one person can be. Leaving one makes room.
  too_many_circles: 409,
  core_full: 409,
  last_core_member: 409,
  must_join_first: 409,
  // Something private for someone they have said it isn't.
  said_not_them: 409,
  last_way_in: 409,
  // Still shared with a circle they are no longer in, so it can't change. Once it is taken out of there, it can.
  left_circle: 409,
  media_in_use: 409,
  // A letter by post, when nobody said where these people live.
  city_needed: 409,
  // They haven't agreed yet that what they share is checked first. Nothing was shared.
  check_needed: 409,
  // They blocked this person themselves, so nothing can go to them directly.
  you_blocked_them: 409,
  // An admin can't decide about what they made or reported themselves.
  not_yours_to_decide: 409,
  // The settings of Anvaya still name this account, so it has to be taken out of there before it can close.
  still_an_admin: 409,
  // A core member took it out of this circle.
  taken_out: 409,
  letter_landed: 409,
  // Not a story told by voice, by someone the family has recognised, and judged gentle.
  not_for_children: 409,
  // It isn't what the adult saw, so they have to see it again.
  look_again: 409,
  // Someone with neither a password nor a passkey could never close a child's view.
  way_in_needed: 409,
  // They look after as many children here as one person can.
  children_full: 409,
  // Not every parent of this child has said yes to this circle. Only a parent ever hears it.
  child_not_allowed_here: 409,
  // The circle was made without children, so no child can be named or allowed in it.
  circle_without_children: 409,
  // Two people look after this child, or have been asked to. Nobody can be put out, so there is no place.
  parents_full: 409,
  // The other parent looks after this child too, so the profile isn't one person's to remove. They can step back.
  not_only_parent: 409,
  // Without them, nobody would look after this child. They can remove the profile.
  last_parent: 409,
  // Others can't hear a story there yet, so there is nothing to add a side to.
  no_story_yet: 409,
  // They have added as many sides here as one person can. Deleting one makes room.
  sides_full: 409,
  // The story was told, or somebody else was asked instead.
  not_waiting: 409,
  // It was asked for a child who was kept out of that circle since. Nobody else can open it any more, so ask it anew.
  kept_back: 409,
  // Something else was sent under this id already. Nothing was made or changed.
  already_sent: 409,
  // A recording that is still being cleaned. Asking again in a moment works.
  still_working: 409,
  // The family's own file.
  file_too_big: 413,
  // Looking at it first would take more than one person's part of a day.
  too_long_to_share: 413,
  // They have sent as much as one person can keep here. Deleting something makes room.
  storage_full: 413,
  // The request itself.
  body_too_big: 413,
  file_type_refused: 415,
  // What was sent doesn't say that it is JSON.
  json_needed: 415,
  link_unusable: 410,
  too_many_tries: 429,
  // As much as one person can send in a day.
  too_many_files: 429,
  internal: 500,
  // Not set up here, or not built yet. Asking again won't help.
  not_ready: 501,
  // The voice helper can't listen or think now. Everything it does has a button too.
  helper_unavailable: 503,
} as const

export type ErrorCode = keyof typeof ERROR_STATUS

const codes = Object.keys(ERROR_STATUS) as [ErrorCode, ...ErrorCode[]]

/** The standard words for each status, from RFC 9110. */
const TITLES: Record<(typeof ERROR_STATUS)[ErrorCode], string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  409: 'Conflict',
  410: 'Gone',
  413: 'Content Too Large',
  415: 'Unsupported Media Type',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  501: 'Not Implemented',
  503: 'Service Unavailable',
}

export const ERROR_CONTENT_TYPE = 'application/problem+json'

/** How every refusal looks, as in RFC 9457. Nothing in it says which address was asked for, or names anybody. */
export const ErrorBody = z.object({
  type: z.literal('about:blank'),
  title: z.string(),
  status: z.int(),
  code: z.enum(codes),
  /** Whose city is needed. */
  people: z.array(PersonId).optional(),
})
export type ErrorBody = z.infer<typeof ErrorBody>

export function errorBody(code: ErrorCode, people?: PersonId[]): ErrorBody & { status: keyof typeof TITLES } {
  const status = ERROR_STATUS[code]
  return { type: 'about:blank', title: TITLES[status], status, code, ...(people && { people }) }
}

/** The contract can name a refusal of its own for one thing that is wrong. It counts only if nothing else is. */
export function refusalIn({ issues }: z.ZodError): ErrorCode {
  const named = issues.map((issue) =>
    issue.code === 'custom' ? (issue.params?.refusal as ErrorCode | undefined) : null,
  )
  return named.find((refusal) => refusal && named.every((one) => one === refusal)) ?? 'invalid_request'
}
