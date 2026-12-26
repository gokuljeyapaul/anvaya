import type { GatheringCard } from '@anvaya/shared'

/** What the newest thing on a card is. To the backend a side is a story too, and it says which one is a side. */
export const kindOfLatest = ({ latest }: Pick<GatheringCard, 'latest'>) => (latest.isSide ? 'added' : latest.kind)
