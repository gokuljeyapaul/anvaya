import type { DatabasePort, FilesPort, SignInPort } from '../../integrations/ports'
import { kindOf, PlainError } from '../plain-error'
import { listFiles } from './files'
import { checkTheyBelongTogether, PAIR } from './pair'
import { FAMILIES, purposeOf } from './purpose'

/** Typed in by whoever means it. */
const APP_NAME = 'anvaya'

/** Ours by name, so a table that something else keeps in the same database is never touched. */
const TABLES = [
  ...['person', 'circle', 'circle_member', 'call_name', 'invitation', 'consent'],
  ...['member_confirmation', 'passkey', 'passkey_challenge', 'recovery_code', 'known_phone'],
  ...['thread', 'turn', 'link', 'heard', 'kept_word', 'word_keeper', 'show_choice', 'job', 'derived'],
  ...['spending', 'spending_share', 'served'],
  ...['letter', 'letter_delivery', 'letter_media', 'letter_draft', 'letter_draft_media', 'letter_made', 'letter_job'],
  ...['memory', 'memory_circle', 'memory_thing'],
  ...['child', 'child_shelf', 'child_view', 'guardian', 'was_parent', 'child_circle', 'tag'],
  ...['voice', 'voice_circle', 'reading', 'reading_job', 'helper_conversation', 'helper_day'],
  ...['session', 'password_reset', 'guess', 'sent_once'],
  ...['media', 'upload_day', 'post', 'post_circle', 'post_media', 'timeline_key', 'seen'],
  ...['change', 'hang_up', 'file_link'],
  ...['event', 'file_to_delete', 'clean_up', 'storage_pair'],
  ...['safety_check', 'safety_left', 'safety_look', 'safety_spending', 'closed_file', 'report', 'block', 'taken_out'],
  // Not what admins did: nobody can delete that.
  ...['admin_case', 'admin_closure', 'admin_session'],
]

export interface WipeNeeds {
  db: DatabasePort
  files: Pick<FilesPort, 'list' | 'remove' | 'size' | 'read' | 'write'>
  signIn: Pick<SignInPort, 'removeEveryLogin'>
}

/** Removes everybody and everything. Only ever asked for by hand. Run it again if it could not finish. */
export function createWipe({ db, files, signIn }: WipeNeeds) {
  async function removeFiles(): Promise<void> {
    const failed: unknown[] = []
    // What the police may need stays, here too. Only somebody who may decide that can take it out of the database.
    const kept = await db.query<{ path: string }>('select unnest(paths) as path from child_case')
    const keep = new Set(kept.map(({ path }) => path))
    for (const path of (await listFiles(db, files)).keys()) {
      if (keep.has(path)) continue
      await files.remove([path]).catch((error: unknown) => failed.push(error))
    }
    if (failed.length > 0) throw failed[0]
    // Only now, because it says where the files are.
    await db.query('delete from file_place where path <> all ($1::text[])', [[...keep]])
  }

  /** They stop belonging together at the same moment, so whatever fails after that, it can be run again. */
  const removeRows = () =>
    db.transaction(async (tx) => {
      if ((await purposeOf(tx)) === 'families') throw familiesAreHere()
      await tx.query(`truncate ${TABLES.join(', ')}`)
      await files.remove([PAIR])
    })

  return async ({ appName }: { appName: string }): Promise<void> => {
    if (appName !== APP_NAME) throw new PlainError('Nothing was wiped. That needs the exact name of this app.')
    if ((await purposeOf(db)) === 'families' || (await files.size(FAMILIES)) !== null) throw familiesAreHere()
    await checkTheyBelongTogether({ db, files }, false)
    const failed: string[] = []
    const attempt = (what: string, work: Promise<unknown>) =>
      work.catch((error: unknown) => failed.push(`${what} (${kindOf(error)})`))
    await attempt('rows', removeRows())
    await attempt('logins', signIn.removeEveryLogin())
    await attempt('files', removeFiles())
    if (failed.length > 0) throw new PlainError(`Not everything could be wiped: ${failed.join(', ')}. Run it again.`)
  }
}

const familiesAreHere = () => new PlainError('Families are here, so nothing is ever wiped again. Nothing was touched.')
