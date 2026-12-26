import { chatPrices } from '../../api/src/integrations/sarvam/chat-prices'

/** Prices in paise, from docs.sarvam.ai on 25 December 2026. */
export const PER_TOKEN_IN = chatPrices.perTokenIn
export const PER_TOKEN_OUT = chatPrices.perTokenOut
/** Sarvam Prism. What it answers is free. */
export const PER_TOKEN_JUDGED = 0.0004
export const PER_CHARACTER = 0.2
export const PER_SECOND_HEARD = 49 / 60
export const PER_SECOND_DICTATED = 50 / 60
export const PAISE_A_PAGE = 50
/** Slow, clear speech. */
const CHARACTERS_A_SECOND = 10
const TOKENS_IN = 500

export const paiseToSay = (text: string) => text.length * PER_CHARACTER
export const paiseToHear = (text: string) => (text.length / CHARACTERS_A_SECOND) * PER_SECOND_HEARD
export const paiseToDictate = (text: string) => (text.length / CHARACTERS_A_SECOND) * PER_SECOND_DICTATED
export const rupees = (paise: number) => `₹${(paise / 100).toFixed(paise > 0 && paise < 100 ? 4 : 2)}`

export const paiseToJudge = (tokens: number) => tokens * PER_TOKEN_JUDGED
export const paiseToThink = (tokensOut: number) => TOKENS_IN * PER_TOKEN_IN + tokensOut * PER_TOKEN_OUT
