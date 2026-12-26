import type { GatheringCard } from '@anvaya/shared'

type Latest = GatheringCard['latest']

/** What the newest thing on a card is. A side is called a story too, for apps from before, and only `isSide` tells. */
export const kindOfLatest = ({ kind, isSide }: Latest): Latest['kind'] | 'added' => (isSide ? 'added' : kind)
