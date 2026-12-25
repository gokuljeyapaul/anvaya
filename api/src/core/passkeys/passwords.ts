import type { Input, PersonId } from '@anvaya/shared'
import type { Guessing } from '../../access/guessing'
import type { KnownPhones } from '../../access/known-phones'
import { noteChange } from '../../access/way-in-changes'
import type { DatabasePort, SignInPort } from '../../integrations/ports'
import { fingerprintOfCode, giveNewCode } from './codes'
import { findMyself, holdMyself } from './keeping'
import type { Myself } from './keeping'
import type { Prove, Unproven } from './proving'

export interface PasswordsNeeds {
  db: DatabasePort
  signIn: SignInPort
  guessing: Pick<Guessing, 'ownCode' | 'newEmail' | 'startAgain'>
  phones: Pick<KnownPhones, 'find' | 'forgetOthers' | 'remember'>
}

/** The phone in their hand, which stays signed in when the others don't. */
export interface ThisPhone {
  address: string
  sessionToken: string | null
  /** What it keeps since somebody came in on it with a password. */
  phone: string | null
}

/** A new recovery code in place of the last. Shown once, and null when there was none. */
interface ChosenSignedIn extends Chosen {
  recoveryCode: string | null
}
interface Written {
  email: string
  recoveryCode: string | null
}

type Refused = 'invalid_request' | Unproven
/** The phone is known from now on. This is what it has to keep. */
interface Chosen {
  phone: string | null
}

/** It was refused, so nothing that was done on the way may stay. */
class NotChosen extends Error {}

/** Choosing a password, with a proof or with a link from an email. */
export function createPasswords({ db, signIn, guessing, phones }: PasswordsNeeds, prove: Prove) {
  /** After the change is saved, or somebody who is just coming in could slip through. */
  async function signOutOthers({ id, loginId }: Myself, { sessionToken, phone }: Omit<ThisPhone, 'address'>) {
    await signIn.endSessions(loginId, sessionToken ?? undefined)
    await phones.forgetOthers(id, phone)
  }

  async function proveWithCode(personId: PersonId, codeHash: string): Promise<Myself | Unproven> {
    const me = await findMyself(db, 'id', personId)
    const isRight = async () =>
      (await db.query('select 1 from recovery_code where person_id = $1 and code_hash = $2', [personId, codeHash]))
        .length > 0
        ? true
        : null
    const proved = await guessing.ownCode(personId, isRight)
    if (proved === 'too_many_tries') return proved
    return proved && me ? me : 'wrong_credentials'
  }

  /** Whatever became of their recovery code happens only if the password was really chosen, and at the same moment. */
  function chooseAs(
    me: Myself,
    codeHash: string | null,
    choose: (tx: DatabasePort) => Promise<{ email: string; endsCode: boolean } | null>,
  ): Promise<Written | null> {
    const work = async (tx: DatabasePort) => {
      // Before anything else is held, because whoever uses such a link holds that first as well.
      await signIn.endPasswordResets(me.loginId, tx)
      if (!(await holdMyself(tx, me))) throw new NotChosen()
      const [code] = await tx.query<{ hash: string }>(
        'select code_hash as hash from recovery_code where person_id = $1',
        [me.id],
      )
      if (codeHash !== null && code?.hash !== codeHash) throw new NotChosen()
      const chosen = await choose(tx)
      if (!chosen) throw new NotChosen()
      const isOver = code !== undefined && (chosen.endsCode || codeHash !== null)
      return { email: chosen.email, recoveryCode: isOver ? await giveNewCode(tx, me.id) : null }
    }
    return db.transaction(work).catch((error: unknown) => {
      if (error instanceof NotChosen) return null
      throw error
    })
  }

  const addFirst = (me: Myself, codeHash: string | null, login: { email: string; password: string }, address: string) =>
    guessing.newEmail(address, () =>
      chooseAs(me, codeHash, async (tx) =>
        (await signIn.addPassword(me.loginId, login, tx)) ? { email: login.email, endsCode: false } : null,
      ),
    )

  async function replace(me: Myself, codeHash: string | null, password: string, here: ThisPhone) {
    const replaced = await chooseAs(me, codeHash, async (tx) => {
      const email = await signIn.replacePassword(me.loginId, password, tx)
      if (email === null) return null
      await noteChange(tx, me.id)
      return { email, endsCode: true }
    })
    if (replaced !== null) await signOutOthers(me, here)
    return replaced
  }

  return {
    signOutOthers,

    async set(
      personId: PersonId,
      { email, password, proof }: Input<'addPassword'>,
      here: ThisPhone,
    ): Promise<ChosenSignedIn | Refused> {
      const codeHash = 'recoveryCode' in proof ? await fingerprintOfCode(proof.recoveryCode) : null
      const me = await ('recoveryCode' in proof
        ? proveWithCode(personId, codeHash ?? '')
        : prove(personId, 'add_password', proof, here.address))
      if (typeof me === 'string') return me
      const current = await signIn.emailOf(me.loginId)
      if (!fits(email, current)) return 'invalid_request'
      const chosen =
        current === null
          ? await addFirst(me, codeHash, { email: email ?? '', password }, here.address)
          : await replace(me, codeHash, password, here)
      if (chosen === null) return 'wrong_credentials'
      if (chosen === 'too_many_tries') return chosen
      const phone = await phones.remember(here.phone, me.id, chosen.email)
      return { phone, recoveryCode: chosen.recoveryCode }
    },

    /**
     * With the link from an email. Whoever opened the account may not be who reads that inbox, so nothing that opened it
     * before does any more. Null when the link is no good.
     */
    async finishReset(
      input: Input<'finishPasswordReset'>,
      { address, phone }: Omit<ThisPhone, 'sessionToken'>,
    ): Promise<Chosen | null> {
      const changed: { me: Myself | null; email: string | null } = { me: null, email: null }
      const done = await signIn.finishPasswordReset(input, ({ loginId, tx }, choose) => {
        const work = async (tx: DatabasePort) => {
          await tx.query('select 1 from person where login_id = $1 for no key update', [loginId])
          const me = await findMyself(tx, 'login_id', loginId)
          changed.email = await choose()
          if (changed.email === null) return false
          if (me) await forgetWaysIn(tx, me.id)
          changed.me = me
          return true
        }
        return tx ? work(tx) : db.transaction(work)
      })
      const { me, email } = changed
      if (!done || email === null) return null
      if (!me) return { phone: null }
      await guessing.startAgain(me.id, { email, address, phone: await phones.find(phone, email) })
      await signOutOthers(me, { sessionToken: null, phone: null })
      return { phone: await phones.remember(phone, me.id, email) }
    },
  }
}

/** The first password needs an email. After that it stays the same one. */
function fits(email: string | undefined, current: string | null): boolean {
  if (current === null) return email !== undefined
  return email === undefined || email === current.toLowerCase()
}

async function forgetWaysIn(tx: DatabasePort, personId: PersonId): Promise<void> {
  await tx.query('delete from passkey where person_id = $1', [personId])
  await tx.query('delete from recovery_code where person_id = $1', [personId])
  await noteChange(tx, personId)
}
