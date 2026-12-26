import type { Ports, Settings } from './anvaya-needs'
import { movingFilesAfter } from './access/sight'
import { createChanges } from './core/changes'
import { createLinks } from './core/links'
import { ASK_AGAIN_SECONDS } from './share-wait'

/**
 * The outside world as the modules get it. Every transaction that ends what somebody can see also ends their links to
 * it, and a file that had to move is still found by its first path. So no module has to think of either.
 */
export function watching(
  { database, files, copies, safety, ...rest }: Ports,
  settings: Settings & { now: () => Date },
) {
  const { report, background } = settings
  const links = createLinks({ ...settings, db: database, files })
  const watched = movingFilesAfter(database, () => {
    background(links.move())
  })
  const changes = createChanges({
    ...settings,
    db: watched,
    askAgainSeconds: settings.askAgainSeconds ?? ASK_AGAIN_SECONDS,
  })

  return {
    ports: {
      ...rest,
      database: watched,
      files: links.files,
      copies: links.copiesOf(copies),
      safety: links.listening(safety),
    },
    playLink: links.playLink,
    changes,
    /**
     * Asks once, however much there is to do, and only moves files when one has to. True when somebody has yet to be
     * told of a letter or a question, or when we couldn't find out.
     */
    everyMinute: async (): Promise<boolean> => {
      const due = await changes.tick().catch(report)
      if (due?.hasToMove) await links.move().catch(report)
      return due?.hasToTell ?? true
    },
  }
}
