/** `closed`: they closed the phone's own list again. `not_possible`: show the link, so that they can copy it. */
export type Shared = 'shared' | 'copied' | 'closed' | 'not_possible'

/** Opens the phone's own way to pass something on. On a laptop without one, it copies the link. */
export async function shareLink(url: string, text: string): Promise<Shared> {
  // Older browsers have neither, and TypeScript only knows new ones.
  const { share, clipboard } = navigator as Partial<Pick<Navigator, 'share' | 'clipboard'>>
  try {
    if (share) {
      await share.call(navigator, { text, url })
      return 'shared'
    }
    if (!clipboard) return 'not_possible'
    await clipboard.writeText(url)
    return 'copied'
  } catch (error) {
    return error instanceof DOMException && error.name === 'AbortError' ? 'closed' : 'not_possible'
  }
}
