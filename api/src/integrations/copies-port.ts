/** Small enough to send, in memory only. Never kept. */
export interface TemporaryPicture {
  bytes: ArrayBuffer
  contentType: 'image/jpeg' | 'image/png' | 'image/webp'
}

/** As many as anybody looks at of one film. */
export const MOST_STILLS = 8

/** What a Worker can't do by itself with a file in private storage. */
export interface CopiesPort {
  /** At most 1024 pixels on its longer side. Null when nobody can open it. */
  smaller: (path: string) => Promise<TemporaryPicture | null>
  /**
   * One every 10 seconds, and at most 8, spread over the whole film. Null when nobody can open it, or when it goes on
   * after so many seconds.
   */
  stills: (path: string, longest: number) => Promise<TemporaryPicture[] | null>
}
