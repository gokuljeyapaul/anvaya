/** Prices in paise, from docs.sarvam.ai on 25 December 2026. */
const PER_TOKEN_IN = 0.001
const PER_TOKEN_OUT = 0.0025
/** Sarvam Prism. What it answers is free. */
const PER_TOKEN_JUDGED = 0.0004
const PER_CHARACTER = 0.2
const PER_SECOND_HEARD = 49 / 60
const PER_SECOND_DICTATED = 50 / 60
export const PAISE_A_PAGE = 50
/** Slow, clear speech. */
const CHARACTERS_A_SECOND = 10
const TOKENS_IN = 500

let spent = 0
export const spentPaise = () => spent

export const paiseToSay = (text: string) => text.length * PER_CHARACTER
export const paiseToHear = (text: string) => (text.length / CHARACTERS_A_SECOND) * PER_SECOND_HEARD
export const paiseToDictate = (text: string) => (text.length / CHARACTERS_A_SECOND) * PER_SECOND_DICTATED
export const paiseToJudge = (tokens: number) => tokens * PER_TOKEN_JUDGED
export const paiseToThink = (tokensOut: number) => TOKENS_IN * PER_TOKEN_IN + tokensOut * PER_TOKEN_OUT

/** Adds up what Sarvam will charge, from its own answers. */
export function metered(send: typeof fetch): typeof fetch {
  return async (input, init) => {
    const response = await send(input, init)
    if (response.ok && response.status !== 204) spent += costOf(init?.body, await response.clone().json())
    return response
  }
}

interface Answer {
  usage?: Usage
  words?: { end: number }[]
  /** A finished dictation. */
  result?: { usage?: { audio_duration_s: number } } | null
}
type Usage = { prompt_tokens: number; completion_tokens: number } | { input_tokens: number } | { pages_total?: number }

function costOf(body: unknown, answer: unknown): number {
  if (body instanceof FormData) return costOfForm(body)
  const { usage, words, result } = (answer ?? {}) as Answer
  if (result?.usage) return result.usage.audio_duration_s * PER_SECOND_DICTATED
  if (usage) return costOfTokens(usage)
  if (words) return (words.at(-1)?.end ?? 0) * PER_SECOND_HEARD
  return typeof body === 'string' ? costOfText(JSON.parse(body) as { text?: string; input?: string }) : 0
}

const costOfText = ({ text, input }: { text?: string; input?: string }) => (text ?? input ?? '').length * PER_CHARACTER

/** Pages are paid for when they are sent, and a copied voice by the character. Dictation is paid for once it is done. */
function costOfForm(form: FormData): number {
  const text = form.get('text')
  if (typeof text === 'string') return text.length * PER_CHARACTER
  const pictures = form.getAll('file').filter((one) => one instanceof File && one.type.startsWith('image/'))
  return pictures.length * PAISE_A_PAGE
}

function costOfTokens(usage: Usage): number {
  if ('input_tokens' in usage) return paiseToJudge(usage.input_tokens)
  if ('prompt_tokens' in usage) return usage.prompt_tokens * PER_TOKEN_IN + usage.completion_tokens * PER_TOKEN_OUT
  return 0
}
