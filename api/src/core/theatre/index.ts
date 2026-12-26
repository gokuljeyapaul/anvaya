import type { CircleId, Input, PersonId, Scene, Show, TurnId } from '@anvaya/shared'
import { isTalking } from '../../access/hearing'
import { peopleWhoSee, startAnew } from '../../access/sight'
import { stillMay } from '../../access/still-may'
import type { DatabasePort } from '../../integrations/ports'
import type { Jobs } from '../../jobs'

interface Choice {
  circleId: CircleId
  tellerId: PersonId
  /** Null for the rest of the circle, and for one of the two to whom this side of it is still closed. */
  viewerIs: 'asker' | 'teller' | null
  /** Null until someone decides. */
  status: 'approved' | 'off' | null
  keepScenes: number[] | null
  chosenBy: PersonId | null
}

const NOT_OFFERED: Show = { status: 'not_offered', scenes: [] }
const OFF: Show = { status: 'off', scenes: [] }

/** Who sees which scenes of a story's shadow show. Owns: show_choice. */
export function createTheatre(db: DatabasePort, jobs: Pick<Jobs, 'scenesFor'>) {
  async function see(viewer: PersonId, turnId: TurnId, on: DatabasePort = db): Promise<Show> {
    const choice = await readChoice(on, viewer, turnId)
    if (!choice) return NOT_OFFERED
    if (choice.status === 'off' && choice.chosenBy === choice.tellerId) {
      return choice.viewerIs === null ? NOT_OFFERED : OFF
    }
    const scenes = await jobs.scenesFor(on, turnId)
    return choice.viewerIs === 'asker' ? forDirector(choice, scenes) : forAudience(choice, scenes)
  }

  return {
    see,

    /** Null for a choice that isn't allowed: see each reason below. */
    direct(chooser: PersonId, { turnId, status, keepScenes }: Input<'directShow'>): Promise<Show | 'not_found' | null> {
      return db.transaction(async (tx) => {
        if (!(await stillMay(tx, chooser, 'direct_show', { kind: 'turn', id: turnId }))) return 'not_found'
        // So nobody can delete the story halfway through.
        await tx.query('select 1 from turn where id = $1 for key share', [turnId])
        const choice = await readChoice(tx, chooser, turnId)
        if (!choice) return null
        if (status === 'approved') {
          // Only the person who previewed it may share it, and only scenes that exist.
          if (choice.viewerIs !== 'asker' || keepScenes.length === 0) return null
          const scenes = (await jobs.scenesFor(tx, turnId)) ?? []
          if (keepScenes.some((position) => position >= scenes.length)) return null
        }
        const saved = await tx.query(
          `insert into show_choice (turn_id, status, keep_scenes, chosen_by) values ($1, $2, $3::int[], $4)
           on conflict (turn_id) do update
             set status = excluded.status, keep_scenes = excluded.keep_scenes,
                 chosen_by = excluded.chosen_by, chosen_at = now()
             -- When the teller turns their own story's show off, it stays off.
             where not (show_choice.status = 'off' and show_choice.chosen_by = $5)
           returning 1`,
          [turnId, status, keepScenes, chooser, choice.tellerId],
        )
        if (saved.length === 0 && chooser !== choice.tellerId) return null
        await takeOffScreens(tx, turnId, choice)
        return see(chooser, turnId, tx)
      })
    },
  }
}

export type Theatre = ReturnType<typeof createTheatre>

/** Of one that everybody could see, there may be less now. */
async function takeOffScreens(tx: DatabasePort, turnId: TurnId, before: Choice): Promise<void> {
  if (before.status === 'approved') await startAnew(tx, await peopleWhoSee(tx, [{ kind: 'turn', id: turnId }]))
}

/** Before their scenes go. New ones have to be looked at again, but a show that was turned off stays off. */
export async function forgetApprovedShowsOf(tx: DatabasePort, teller: PersonId): Promise<void> {
  await tx.query(
    `delete from show_choice where status = 'approved' and turn_id in (select id from turn where author_id = $1)`,
    [teller],
  )
}

/** The person who asked previews every scene, including those they took out. */
function forDirector({ status, keepScenes }: Choice, scenes: Scene[] | null): Show {
  if (scenes === null) return { status: 'waiting', scenes: [] }
  if (scenes.length === 0) return NOT_OFFERED
  return {
    status: status ?? 'preview',
    scenes: scenes.map((scene, position) => ({
      ...scene,
      kept: status === null || (keepScenes ?? []).includes(position),
    })),
  }
}

/** Everyone else sees only what was approved, and otherwise can't tell there was ever a show. */
function forAudience({ status, keepScenes }: Choice, scenes: Scene[] | null): Show {
  if (status !== 'approved' || scenes === null) return NOT_OFFERED
  const kept = scenes.filter((_, position) => keepScenes?.includes(position))
  return { status, scenes: kept.map((scene) => ({ ...scene, kept: true })) }
}

/** Null for anything but a story. */
async function readChoice(db: DatabasePort, viewer: PersonId, turnId: TurnId): Promise<Choice | null> {
  const [choice] = await db.query<Choice>(
    `select thread.circle_id as "circleId", thread.teller_id as "tellerId", choice.status,
            case when not ${isTalking('$2')} then null when thread.asked_by = $2 then 'asker' else 'teller' end as "viewerIs",
            choice.keep_scenes as "keepScenes", choice.chosen_by as "chosenBy"
       from turn
       join thread on thread.id = turn.thread_id
       left join show_choice choice on choice.turn_id = turn.id
      where turn.id = $1 and turn.kind = 'story'`,
    [turnId, viewer],
  )
  return choice ?? null
}
