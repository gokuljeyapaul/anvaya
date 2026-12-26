import { hashToken } from '../../access/secret-token'
import type { DatabasePort, SignInPort } from '../../integrations/ports'
import { endViewsOf } from '../children'

/**
 * Whatever signs somebody out somewhere ends being an admin there too. Around the port, so that no way is forgotten, and
 * first, because it needs nobody else. A child's view on such a phone ends as well.
 */
export function endingAdminsToo(db: DatabasePort, signIn: SignInPort): SignInPort {
  async function endThoseOf(tx: DatabasePort, loginId: string, but?: string): Promise<void> {
    const butHash = but === undefined ? null : await hashToken(but)
    await endViewsOf(tx, loginId, butHash)
    await tx.query(
      `delete from admin_session using person
        where person.id = person_id and login_id = $1 and session_hash is distinct from $2`,
      [loginId, butHash],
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
  return Object.assign(Object.create(signIn) as SignInPort, ending)
}
