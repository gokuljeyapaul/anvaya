import { createAnvaya } from '../anvaya'
import type { Anvaya, Ports } from '../anvaya'
import { anvayaSettingsIn } from '../anvaya-settings'
import { chooseSafety } from '../choose-safety'
import { chooseAi } from '../choose-ai'
import { liveChoice, needed, readChoices, WrongSetting } from '../choices'
import type { Settings } from '../choices'
import {
  connectCopies,
  connectEmail,
  connectFiles,
  connectHyperdrive,
  connectLive,
  connectSignIn,
} from '../connect-live'
import type { DatabasePort } from '../integrations/ports'
import { sendResetWith } from '../reset-email'
import { report } from './log'
import { liveSettings } from './settings'
import type { Env } from './settings'

export interface Run {
  /** Cloudflare keeps the Worker going until this is done, for a while after the answer. */
  waitUntil: (work: Promise<unknown>) => void
}

/** Anvaya for one run. A Worker may not use a connection that another run opened, so each opens and closes its own. */
export async function withAnvaya<T>(env: Env, run: Run, work: (anvaya: Anvaya) => Promise<T>): Promise<T> {
  const settings = liveSettings(env)
  // Refuses everything that only pretends.
  readChoices(settings)
  // Or every run would make one of its own, and no link would open.
  needed(settings, 'LINK_SECRET')
  const chosen = anvayaSettingsIn(settings)
  const { database, close } = connectHyperdrive(env.HYPERDRIVE)
  const working: Promise<void>[] = []
  const background = (more: Promise<void>) => void working.push(more.catch(report))
  const afterwards = async () => {
    // What is going on may start something more.
    while (working.length > 0) await Promise.all(working.splice(0))
    await close().catch(report)
  }
  try {
    return await work(createAnvaya(livePorts(settings, database, env), { ...chosen, report, background }))
  } finally {
    run.waitUntil(afterwards())
  }
}

function livePorts(settings: Settings & { WEB_ORIGIN: string }, database: DatabasePort, env: Env): Ports {
  // Called on its own, because a Worker's fetch refuses to be anybody's method.
  const send: typeof fetch = (input, init) => fetch(input, init)
  const email = settings.EMAIL === 'resend' ? connectEmail(settings, send) : null
  const signIn = connectSignIn(settings, send, {
    db: database,
    webOrigin: settings.WEB_ORIGIN,
    sendReset: sendResetWith(email),
  })
  const files = connectFiles(settings, send)
  const live = liveChoice(settings)
  if (live === 'memory') throw new WrongSetting('LIVE', live, 'forgets who is there between two runs of the Worker.')
  return {
    database,
    signIn,
    files,
    // First, because without its key nothing could be shared at all.
    safety: chooseSafety(settings, send, files),
    copies: connectCopies(files, { images: env.IMAGES, media: env.MEDIA }),
    ai: chooseAi(settings, send),
    email,
    live: live === 'off' ? null : connectLive(env.LIVE_LINES),
  }
}
