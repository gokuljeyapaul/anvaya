/** What each job may ask Sarvam for, so nothing dearer is bought by mistake. The other jobs are older and freer. */
const ALLOWED: Record<string, RegExp> = {
  judging: /^\/v2\/systemone$/u,
  dictation: /^\/(text-to-speech|v2\/dictate\/jobs(\/[^/]+)?)$/u,
  pages: /^\/doc-ai\/v1\/job\/(parse|[^/]+\/(status|results))$/u,
  helper: /^\/v2\/chat\/completions$/u,
  letters: /^\/translate$/u,
  'copied-voice': /^\/(voices\/clone|speech-to-text\/job\/v1.*)$/u,
}

export function guarded(job: string, send: typeof fetch): typeof fetch {
  const allowed = ALLOWED[job]
  if (!allowed) return send
  return (input, init) => {
    const { hostname, pathname } = new URL(input instanceof Request ? input.url : input)
    // Recordings go to and from Sarvam's storage by signed links. Those cost nothing.
    const fine = hostname === 'api.sarvam.ai' ? allowed.test(pathname) : job === 'copied-voice'
    return fine ? send(input, init) : Promise.reject(new Error(`${job} may not ask ${hostname}${pathname}`))
  }
}
