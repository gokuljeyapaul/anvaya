import { X509Certificate } from 'node:crypto'
import { needed, settingOr } from './choices'
import type { Settings } from './choices'
import { HttpFailed } from './integrations/http-failed'
import { NotReached } from './integrations/reach'
import { DatabaseFailed } from './integrations/supabase'

/** Every code Node has for a server that couldn't prove who it is. */
const NOT_PROVEN = /CERT|UNABLE_TO|SELF_SIGNED/
const NOT_FOUND = /^(?:ENOTFOUND|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH|ECONNREFUSED|ETIMEDOUT|XX000|08006)$/
const COPY_CA =
  'Change DATABASE_CA: the whole certificate of this project, from SSL Configuration at Supabase, each line on its own line.'
const COPY_URL =
  'Change DATABASE_URL: at Supabase, under Connect, copy the address of the Transaction pooler again, and put the password into it.'

/** What to save anew after this, or null when no setting is to blame. Never a value: anybody can read it. */
export function whatToChange(error: unknown, settings: Settings): string | null {
  if (error instanceof DatabaseFailed) return aboutDatabase(error.code, settings)
  if (error instanceof HttpFailed) return aboutAnswer(error.message, error.status, settings)
  if (error instanceof NotReached) return aboutAddress(error.message)
  return null
}

function aboutDatabase(code: string, settings: Settings): string | null {
  if (NOT_PROVEN.test(code)) {
    const certificate = settingOr(settings, 'DATABASE_CA', '')
    return isCertificate(certificate) ? COPY_CA : `What DATABASE_CA has is no whole certificate. ${COPY_CA}`
  }
  if (code === '28P01') return 'The password in DATABASE_URL is wrong. Choose a new one at Supabase, and put it there.'
  return NOT_FOUND.test(code) ? COPY_URL : null
}

function isCertificate(text: string): boolean {
  try {
    return new X509Certificate(text).ca
  } catch {
    return false
  }
}

function aboutAnswer(message: string, status: number, settings: Settings): string | null {
  const isRefused = [400, 401, 403].includes(status)
  if (message.startsWith('Supabase')) {
    return isRefused
      ? 'Change SUPABASE_SECRET_KEY: a secret key of the project that SUPABASE_URL names. It starts with sb_secret_.'
      : null
  }
  const bucket = needed(settings, 'R2_BUCKET')
  if (status === 404) {
    return `There must be a bucket called exactly ${bucket}, and R2_ENDPOINT must be the address shown with its token.`
  }
  return isRefused
    ? `Change R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY: both of one token, with Object Read & Write for the bucket ${bucket}, without a space or a line break.`
    : null
}

function aboutAddress(message: string): string {
  if (message.startsWith('Supabase')) return 'Look at SUPABASE_URL, and whether the project is running.'
  return 'Look at R2_ENDPOINT, which is https and then youraccount.r2.cloudflarestorage.com, and at R2_ACCESS_KEY_ID, which has no space or line break.'
}

/** From an address that can't be right, before anybody is asked. */
export function wrongIn(databaseUrl: string): string | null {
  if (/\[YOUR-PASSWORD\]/i.test(databaseUrl)) {
    return 'DATABASE_URL still says [YOUR-PASSWORD]. Put the password of the database there, without the brackets.'
  }
  return isReadable(databaseUrl)
    ? null
    : 'DATABASE_URL cannot be read. Its password must have only letters and digits, so choose a new one at Supabase.'
}

function isReadable(address: string): boolean {
  try {
    const { username, password } = new URL(address)
    decodeURIComponent(username + password)
    return username !== ''
  } catch {
    return false
  }
}

/** From GitHub's machines in the middle of America to Virginia it is about 35, from the West 70, to India over 200. */
const FAR_MS = 120

/** The journeys ask about 70,000 times, and mostly wait for the answer. */
export function farSentence(timesMs: number[]): string | null {
  const middle = Math.round(timesMs.toSorted((a, b) => a - b)[Math.floor(timesMs.length / 2)] ?? 0)
  if (middle < FAR_MS) return null
  return `The database takes ${String(middle)} ms to answer, so the journeys may take too long. The region of its project should be East US (North Virginia).`
}
