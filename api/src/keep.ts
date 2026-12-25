import type { Keep, Kind } from './core/housekeeping'
import { settingOr, wholeNumber } from './choices'
import type { Settings } from './choices'

const NEVER = 'never'

const SETTINGS: Record<Kind, string> = {
  unusedUploads: 'KEEP_UNUSED_UPLOADS',
  lostFiles: 'KEEP_LOST_FILES',
  endedLinks: 'KEEP_ENDED_LINKS',
  finishedWork: 'KEEP_FINISHED_WORK',
  failedWork: 'KEEP_FAILED_WORK',
  records: 'KEEP_RECORDS',
  quietCircles: 'KEEP_QUIET_CIRCLES',
}

/** How long each kind of thing is kept: whole days, or never cleared. What nobody chose is left out. */
export function keepIn(settings: Settings): Partial<Keep> {
  const chosen = Object.entries(SETTINGS)
    .filter(([, name]) => settingOr(settings, name, '') !== '')
    .map(([kind, name]) => [kind, settings[name] === NEVER ? NEVER : wholeNumber(settings, name, 1, 1)])
  return Object.fromEntries(chosen) as Partial<Keep>
}
