import { z } from 'zod'
import { endpoints } from '../endpoint'
import { Email, Language, Name, Password, Person, Profile } from '../models'
import { UsedPasskey } from '../passkey'
import { anyone, signedIn, none, Done, Token } from './parts'

/** Signing in, and what each person says about themselves and agrees to. */
export const accounts = endpoints({
  // Accounts. The session itself travels in an HttpOnly cookie, never in a body.
  signUp: {
    method: 'POST',
    path: '/accounts',
    access: anyone,
    input: z.object({ name: Name, email: Email, password: Password, language: Language }),
    output: Person,
  },
  signIn: {
    method: 'POST',
    path: '/sessions',
    access: anyone,
    input: z.object({ email: Email, password: z.string().min(1).max(128) }),
    output: Person,
  },
  startGoogle: {
    method: 'POST',
    path: '/sessions/google',
    access: anyone,
    input: none,
    output: z.object({ url: z.url() }),
  },
  finishGoogle: {
    method: 'POST',
    path: '/sessions/google/finish',
    access: anyone,
    input: z.object({ code: z.string().min(1), state: z.string().min(1) }),
    output: Person,
  },
  signOut: { method: 'DELETE', path: '/sessions/current', access: signedIn, input: none, output: Done },
  requestPasswordReset: {
    method: 'POST',
    path: '/password-resets',
    access: anyone,
    input: z.object({ email: Email }),
    output: Done,
  },
  finishPasswordReset: {
    method: 'POST',
    path: '/password-resets/finish',
    access: anyone,
    input: z.object({ token: Token, password: Password }),
    output: Done,
  },

  // The profile of whoever is signed in
  seeProfile: { method: 'GET', path: '/me', access: signedIn, input: none, output: Profile },
  updateProfile: {
    method: 'PUT',
    path: '/me',
    access: signedIn,
    input: Profile.omit({ id: true, joined: true }),
    output: Profile,
  },
  /** Their password, a passkey asked for just this, or the email of someone who signs in with Google and has neither. */
  closeAccount: {
    method: 'DELETE',
    path: '/me',
    access: signedIn,
    input: z
      .object({
        password: z.string().min(1).max(128).optional(),
        email: Email.optional(),
        passkey: UsedPasskey.optional(),
      })
      .refine((proof) => Object.values<unknown>(proof).filter((one) => one !== undefined).length === 1),
    output: Done,
  },

  // Consent. Lending a voice needs more than this: see `lendVoice`.
  setConsent: {
    method: 'PUT',
    path: '/consents/:kind',
    access: signedIn,
    input: z.object({ kind: z.enum(['ai_processing']), granted: z.boolean() }),
    output: Done,
  },
})
