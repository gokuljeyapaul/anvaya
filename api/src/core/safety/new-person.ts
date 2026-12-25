import type { Input, Person, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import type { Checking } from './checking'

type NewPerson = Pick<Input<'signUp'>, 'name' | 'language'> & { loginId: string }

/**
 * Somebody who opens an account. The page says there that whatever they share is looked at first. Others read "?" until
 * their name was.
 */
export async function addPerson(
  tx: DatabasePort,
  safety: Pick<Checking, 'mark'>,
  { loginId, name, language }: NewPerson,
): Promise<Person> {
  const [person] = await tx.query<{ id: PersonId }>(
    `insert into person (login_id, name, wanted_name, language, agreed_at) values ($1, '?', $2, $3, now()) returning id`,
    [loginId, name, language],
  )
  if (!person) throw new Error('An insert returned no person')
  await safety.mark(tx, { kind: 'person', id: person.id }, person.id)
  return { id: person.id, name, language, joined: true }
}
