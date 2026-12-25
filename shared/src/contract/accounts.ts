import { z } from 'zod'
import { endpoints } from '../endpoint'
import { Consent, Email, Language, NewName, Password, Person, Profile, TypedPassword } from '../models'
import { anyone, signedIn, listOf, none, Done, Proven, Token } from './parts'

/** Signing in, and what each person says about themselves and agrees to. */
export const accounts = endpoints({
  // Accounts. The session itself travels in an HttpOnly cookie, never in a body.
  signUp: {
    method: 'POST',
    path: '/accounts',
    summary: 'Open an account with an email and a password',
    tag: 'Accounts',
    statuses: [201],
    access: anyone,
    input: z.object({ name: NewName, email: Email, password: Password, language: Language }),
    output: Person,
  },
  signIn: {
    method: 'POST',
    path: '/sessions',
    summary: 'Sign in with an email and a password',
    tag: 'Accounts',
    statuses: [200],
    access: anyone,
    input: z.object({ email: Email, password: TypedPassword }),
    output: Person,
  },
  signOut: {
    method: 'DELETE',
    path: '/sessions/current',
    summary: 'Sign out on this phone',
    tag: 'Accounts',
    statuses: [204],
    access: signedIn,
    input: none,
    output: Done,
  },
  signOutOthers: {
    method: 'DELETE',
    path: '/sessions',
    summary: 'Sign out on every other phone',
    tag: 'Accounts',
    statuses: [204],
    access: signedIn,
    input: none,
    output: Done,
  },
  requestPasswordReset: {
    method: 'POST',
    path: '/password-resets',
    summary: 'Ask for an email with a link to a new password',
    tag: 'Accounts',
    statuses: [204],
    access: anyone,
    input: z.object({ email: Email }),
    output: Done,
  },
  /** Everything else that opened the account stops working: every session and passkey, and the recovery code. */
  finishPasswordReset: {
    method: 'POST',
    path: '/password-resets/completion',
    summary: 'Choose a new password with the link from that email',
    tag: 'Accounts',
    statuses: [204],
    access: anyone,
    input: z.object({ token: Token, password: Password }),
    output: Done,
  },

  // The profile of whoever is signed in
  seeProfile: {
    method: 'GET',
    path: '/me',
    summary: 'See your own profile',
    tag: 'Accounts',
    statuses: [200],
    access: signedIn,
    input: none,
    output: Profile,
  },
  updateProfile: {
    method: 'PUT',
    path: '/me',
    summary: 'Change your own profile',
    tag: 'Accounts',
    statuses: [200],
    access: signedIn,
    input: Profile.omit({ id: true, joined: true, check: true }).extend({ name: NewName }),
    output: Profile,
  },
  /** Their password, or a passkey asked for just this. */
  closeAccount: {
    method: 'POST',
    path: '/me/closure',
    summary: 'Close your account, and delete what is yours',
    tag: 'Accounts',
    statuses: [204],
    access: signedIn,
    input: Proven,
    output: Done,
  },

  // Consent. Lending a voice needs more than this: see `lendVoice`.
  /** What they have answered. What they were never asked, or haven't answered, isn't there. */
  seeConsents: {
    method: 'GET',
    path: '/me/consents',
    summary: 'See what you said yes or no to, and when',
    tag: 'Accounts',
    statuses: [200],
    access: signedIn,
    input: none,
    output: listOf(Consent),
  },
  setConsent: {
    method: 'PUT',
    path: '/me/consents/:kind',
    summary: 'Allow AI for what you say and write, or stop allowing it',
    tag: 'Accounts',
    statuses: [204],
    access: signedIn,
    input: z.object({ kind: z.enum(['ai_processing']), granted: z.boolean() }),
    output: Done,
  },
})
