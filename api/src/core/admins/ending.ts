import { hashToken } from '../../access/secret-token'
import type { DatabasePort, SignInPort } from '../../integrations/ports'

/**
 * Whatever signs somebody out somewhere ends being an admin there too. Around the port, so that no way is forgotten, and
 * first, because it needs nobody else.
 */
export function endingAdminsToo(db: DatabasePort, signIn: SignInPort): SignInPort {
  async function endThoseOf(tx: DatabasePort, loginId: string, but?: string): Promise<void> {
    await tx.query(
      `delete from admin_session using person
        where person.id = person_id and login_id = $1 and session_hash is distinct from $2`,
      [loginId, but === undefined ? null : await hashToken(but)],
    )
  }
  const ending: Pick<SignInPort, 'endSession' | 'endSessions' | 'finishPasswordReset'> = {
    async endSession(sessionToken) {
      await db.query('delete from admin_session where session_hash = $1', [await hashToken(sessionToken)])
      await signIn.endSession(sessionToken)
    },
    async endSessions(loginId, but) {
      await endThoseOf(db, loginId, but)
      await signIn.endSessions(loginId, but)
    },
    finishPasswordReset: (input, also = async (_chosen, choose) => (await choose()) !== null) =>
      signIn.finishPasswordReset(input, async (chosen, choose) => {
        const isChosen = await also(chosen, choose)
        if (isChosen) await endThoseOf(chosen.tx ?? db, chosen.loginId)
        return isChosen
      }),
  }
  // Everything else is asked of the port itself.
  return new Proxy(signIn, { get: (port, name) => Reflect.get(name in ending ? ending : port, name) as unknown })
}
