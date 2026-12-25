import type { DatabasePort } from './ports'

/** Whoever checks passwords for us has had too many tries. Named after them. */
export class TooManyTries extends Error {
  constructor(service: string) {
    super(`${service} has had too many tries`)
    this.name = `${service}TooManyTries`
  }
}

/**
 * Something that has to happen together with choosing a new password: `choose` does that, and gives back their email, or
 * null when there is no such login. `tx` is null where passwords are kept apart from our database.
 */
export type WhileChoosing = (
  chosen: { loginId: string; tx: DatabasePort | null },
  choose: () => Promise<string | null>,
) => Promise<boolean>

/**
 * Passwords go in here and are never stored, logged or returned. `address` is where the visitor is, so that whoever is
 * behind this can count tries for each visitor, and not all of them as ours. A given `tx` is for one that keeps
 * passwords in our own database.
 */
export interface SignInPort {
  /** Null when the email already has an account. */
  signUp(input: { email: string; password: string }): Promise<SignedIn | null>
  /** Null when the email and password don't match. Never says which was wrong. */
  signIn(input: { email: string; password: string }, address?: string): Promise<SignedIn | null>
  loginFor(sessionToken: string): Promise<{ loginId: string } | null>
  endSession(sessionToken: string): Promise<void>
  /**
   * For someone who has shown in another way who they are. We make the number of such a login, and the service behind this
   * may never have heard of it.
   */
  openSession(loginId: string): Promise<SignedIn>
  /** Every session of theirs, or every other one. */
  endSessions(loginId: string, but?: string): Promise<void>
  /** Null for someone without one. */
  emailOf(loginId: string): Promise<string | null>
  hasPassword(loginId: string): Promise<boolean>
  /** From now on they can sign in with these too, as the same login. False when the email has an account already. */
  addPassword(loginId: string, login: { email: string; password: string }, tx?: DatabasePort): Promise<boolean>
  /** Takes the place of the one they have. Null when they have none. Ends nothing by itself. */
  replacePassword(loginId: string, password: string, tx?: DatabasePort): Promise<string | null>
  /**
   * Asks someone who is signed in to show that it is really them. Gives back the email they sign in with, or null when
   * the password is wrong or they have none. Never says why, and opens no session.
   */
  prove(loginId: string, password: string, address?: string): Promise<{ email: string } | null>
  /** Ends its sessions too. Removing one that is gone already is fine. */
  removeLogin(loginId: string): Promise<void>
  /** Only for wiping everything. */
  removeEveryLogin(): Promise<void>
  sendPasswordReset(email: string): Promise<void>
  /** No link for a new password that was sent before works any more. */
  endPasswordResets(loginId: string, tx?: DatabasePort): Promise<void>
  /** Also ends every other session. False when the token is no longer good. */
  finishPasswordReset(input: { token: string; password: string }, also?: WhileChoosing): Promise<boolean>
}

export interface SignedIn {
  loginId: string
  sessionToken: string
}
