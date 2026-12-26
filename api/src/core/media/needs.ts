import type { DatabasePort, FilesPort } from '../../integrations/ports'
import type { PlayLink } from '../links'
import type { Trash } from '../trash'
import type { MediaLimits } from './rules'

export interface MediaNeeds {
  db: DatabasePort
  files: FilesPort
  playLink: PlayLink
  trash: Trash
  limits: MediaLimits
  now: () => Date
  background: (work: Promise<void>) => void
  /** Notes that a file has arrived, as part of the caller's transaction. */
  noteArrival: (tx: DatabasePort, mediaId: string) => Promise<void>
  /** Starts work on what has arrived. Nobody waits for it. */
  wake: () => void
}
