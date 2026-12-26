/** What runs in the page itself. Each is handed over as text, so it can't use anything from around it. */

/** What is wrong with the manifest that the page names. Nothing, when it names none. */
export async function wrongWithManifest(): Promise<string[]> {
  const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')?.href
  if (!link) return []
  interface Manifest {
    start_url: string
    scope: string
    icons: { src: string }[]
  }
  const nothing: Manifest = { start_url: '/', scope: '/', icons: [] }
  const {
    start_url: start,
    scope,
    icons,
  } = { ...nothing, ...((await (await fetch(link)).json()) as Partial<Manifest>) }
  const home = `${location.origin}/`
  const wrong = [start, scope].filter((one) => new URL(one, link).href !== home).map((one) => `It begins at ${one}`)
  if (icons.length === 0) wrong.push('It has no icon')
  for (const { src } of icons) {
    const kind = (await fetch(new URL(src, link))).headers.get('content-type') ?? ''
    // A picture that is gone is answered with the page.
    if (!kind.startsWith('image/')) wrong.push(`${src} is no picture`)
  }
  return wrong
}

export async function wrongWithWorkers(): Promise<string[]> {
  const all = await navigator.serviceWorker.getRegistrations()
  return all.flatMap(({ scope, active, installing, waiting }) => [
    ...(scope === `${location.origin}/` ? [] : [`A service worker is only for ${scope}`]),
    ...((active ?? installing ?? waiting) ? [] : ['A service worker did not start']),
  ])
}

export async function kindOfIcon(): Promise<string | null> {
  const href = document.querySelector<HTMLLinkElement>('link[rel~="icon"]')?.href
  return href ? (await fetch(href)).headers.get('content-type') : 'none'
}

/** Kamala makes an account with a passkey, signs out, and comes back with it. */
export async function makesAndUsesAPasskey(): Promise<{ statuses: number[]; site: string | undefined }> {
  const ask = async (method: string, to: string, body?: object) => {
    const sent = body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
    const answer = await fetch(`/api/v1${to}`, { method, ...sent })
    return { status: answer.status, options: answer.status === 200 ? ((await answer.json()) as unknown) : null } as {
      status: number
      options: { options: never }
    }
  }
  const who = { name: 'Kamala', language: 'ta-IN' }
  const make = PublicKeyCredential.parseCreationOptionsFromJSON(
    (await ask('POST', '/accounts/passkey/options', who)).options.options,
  )
  const made = (await navigator.credentials.create({ publicKey: make })) as PublicKeyCredential
  const entered = await ask('POST', '/accounts/passkey', { ...who, passkeyName: 'My phone', passkey: made.toJSON() })
  const left = await ask('DELETE', '/sessions/current')
  const wanted = PublicKeyCredential.parseRequestOptionsFromJSON(
    (await ask('POST', '/sessions/passkey/options', {})).options.options,
  )
  const used = (await navigator.credentials.get({ publicKey: wanted })) as PublicKeyCredential
  const back = await ask('POST', '/sessions/passkey', { passkey: used.toJSON() })
  return { statuses: [entered.status, left.status, back.status], site: make.rp.id }
}

/** What the live line says to somebody who is signed in. */
export async function hearsOnTheLine(path: string, ping: string): Promise<unknown> {
  const line = new WebSocket(location.origin.replace(/^http/, 'ws') + path)
  const heard = await new Promise((resolve) => {
    line.onopen = () => {
      line.send(ping)
    }
    line.onmessage = ({ data }) => {
      resolve(data)
    }
    line.onclose = () => {
      resolve('closed')
    }
  })
  line.close()
  return heard
}

/** Says whatever our own rules for the browser refuse. */
export function tellsWhatIsRefused(): void {
  addEventListener('securitypolicyviolation', ({ blockedURI, effectiveDirective }) => {
    // Zod tries once whether it may make code from text, and goes on without.
    if (blockedURI !== 'eval') reportError(new Error(`Refused by ${effectiveDirective}: ${blockedURI}`))
  })
}
