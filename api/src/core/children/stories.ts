import type { ChildId, PersonId, Scene, TurnId } from '@anvaya/shared'
import { mayHear } from '../../access/hearing'
import { hashToken } from '../../access/secret-token'
import type { DatabasePort } from '../../integrations/ports'
import type { Jobs } from '../../jobs'
import type { Theatre } from '../theatre'

export interface ChildStoriesNeeds {
  db: DatabasePort
  jobs: Pick<Jobs, 'gentleJudgementOf'>
  theatre: Pick<Theatre, 'see'>
}

export interface GoodStory {
  guardianId: PersonId
  /** What the teller is called. */
  from: string
  scenes: Scene[]
  /** The fingerprint of all of it. A recording never changes, so the story itself stands for that. */
  seen: string
}

interface Heard {
  guardianId: PersonId
  from: string
  isRecognisedStory: boolean
}

/** Each parent has a shelf of their own, because only they can hear what is on it. */
export interface Shelf {
  childId: ChildId
  guardianId: PersonId
}
export type ReadForChild = (whose: Shelf, turnId: TurnId) => Promise<GoodStory | 'not_found' | 'not_for_children'>

/** Reads a story as it is now. The only place that says what is good enough for a child, and what comes with it. */
export function createReadForChild({ db, jobs, theatre }: ChildStoriesNeeds): ReadForChild {
  /** Whoever may preview a show sees it before it is approved, but a child never does. */
  async function approvedScenes(guardianId: PersonId, turnId: TurnId): Promise<Scene[]> {
    const { status, scenes } = await theatre.see(guardianId, turnId)
    if (status !== 'approved') return []
    return scenes.filter(({ kept }) => kept).map(({ kept: _kept, ...scene }) => scene)
  }

  return async (whose, turnId) => {
    const heard = await hearFor(db, whose, turnId)
    if (!heard) return 'not_found'
    const judgement = heard.isRecognisedStory ? await jobs.gentleJudgementOf(db, turnId) : null
    if (!judgement) return 'not_for_children'

    const { from, guardianId } = heard
    const scenes = await approvedScenes(guardianId, turnId)
    const seen = await hashToken(JSON.stringify([from, judgement.kind, judgement.mood, scenes]))
    return { guardianId, from, scenes, seen }
  }
}

/** Null for anything their adult can't hear, or that was said in another circle. */
async function hearFor(db: DatabasePort, { childId, guardianId }: Shelf, turnId: TurnId): Promise<Heard | null> {
  const [heard] = await db.query<Heard>(
    `select adult.person_id as "guardianId", coalesce(called.name, teller.name) as "from",
            turn.kind = 'story' and turn.speaker_confirmed_by is not null and turn.audio_path is not null
              as "isRecognisedStory"
       from child
       join guardian adult on adult.child_id = child.id and adult.person_id = $3 and adult.agreed_at is not null
       join thread on thread.circle_id = child.circle_id
       join turn on turn.thread_id = thread.id
       join person teller on teller.id = turn.author_id
       left join call_name called on called.circle_id = child.circle_id
        and called.caller_id = adult.person_id and called.person_id = teller.id
      where child.id = $1 and turn.id = $2 and ${mayHear('$3')}`,
    [childId, turnId, guardianId],
  )
  return heard ?? null
}
