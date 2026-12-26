/** For one run. The whole app in one language is less. */
export const MOST_PAISE = 1500
export const rupees = (paise: number) => `₹${(paise / 100).toFixed(2)}`

export interface Payer {
  settings: Partial<Record<string, string>>
  say: (line: string) => void
  /** Null when nobody sits there to answer. */
  ask: ((question: string) => Promise<string>) | null
}

/** Whether a person typed "yes" to the price. Never in CI. */
export async function isYes({ settings, say, ask }: Payer, does: string, most: number): Promise<boolean> {
  if (settings.CI || !ask || !settings.SARVAM_API_KEY) {
    say(settings.SARVAM_API_KEY ? 'Only a person runs this, at their own computer.' : 'SARVAM_API_KEY is missing.')
    return false
  }
  const price = `at most ${rupees(most)} by its prices of 26 December 2026`
  const reply = await ask(`Sarvam's chat model ${does}, ${price}. Type "yes" to pay for it: `)
  if (reply.trim() === 'yes') return true
  say('Nothing was asked, and nothing paid.')
  return false
}

/** As many of them as one run may cost. */
export function within<T extends { price: number }>(all: T[], mostPaise: number): { now: T[]; most: number } {
  let most = 0
  const now = all.filter(({ price }) => {
    if (most + price > mostPaise) return false
    most += price
    return true
  })
  return { now, most }
}
