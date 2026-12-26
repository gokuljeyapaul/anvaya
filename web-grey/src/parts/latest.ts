import type { GatheringCard, ThreadId } from '@anvaya/shared'

type Kind = GatheringCard['latest']['kind']

/**
 * What the newest thing on a card is. The backend calls a side a story too, and doesn't say which it is. So once there
 * are sides, one that isn't in the first thread is only something that was added.
 */
export function kindOfLatest(
  { latest, sides }: Pick<GatheringCard, 'latest' | 'sides'>,
  first: ThreadId,
): Kind | 'added' {
  return latest.kind === 'story' && sides > 0 && latest.threadId !== first ? 'added' : latest.kind
}
