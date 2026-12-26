import { wholeNumber } from './choices'
import type { Settings } from './choices'

export const SHARE_WAIT_MINUTES = 10
export const ASK_AGAIN_SECONDS = 5

/** Neither can be nothing, so the wait can't be switched off by mistake. */
export const shareWaitIn = (settings: Settings) => ({
  shareWaitMinutes: wholeNumber(settings, 'SHARE_WAIT_MINUTES', SHARE_WAIT_MINUTES, 1),
  askAgainSeconds: wholeNumber(settings, 'ASK_AGAIN_SECONDS', ASK_AGAIN_SECONDS, 1),
})
