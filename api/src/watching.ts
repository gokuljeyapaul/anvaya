import type { Ports, Settings } from './anvaya-needs'
import { afterEach } from './access/sight'
import { createChanges, createLines } from './core/changes'
import { createLinks } from './core/links'
import { ASK_AGAIN_SECONDS } from './share-wait'

/**
 * The outside world as the modules get it. Every transaction that ends what somebody can see also ends their links to
 * it, and rings the open screens that have to hear. A file that had to move is still found by its first path, and a session
 * takes its live lines along. So no module has to think of any of these.
 */
export function watching(
  { database, files, copies, safety, signIn, live = null, ...rest }: Ports,
  settings: Settings & { now: () => Date },
) {
  const { report, background } = settings
  const links = createLinks({ ...settings, db: database, files })
  const lines = createLines({ ...settings, db: database, live })
  const watched = afterEach(database, {
    ring: (people) => {
      if (lines.areThere) background(lines.ring(people))
    },
    move: () => {
      background(links.move())
    },
  })
  const changes = createChanges({
    ...settings,
    db: watched,
    hasLive: lines.areThere,
    askAgainSeconds: settings.askAgainSeconds ?? ASK_AGAIN_SECONDS,
  })

  return {
    ports: {
      ...rest,
      database: watched,
      signIn: lines.endedWith(signIn),
      files: links.files,
      copies: links.copiesOf(copies),
      safety: links.listening(safety),
    },
    playLink: links.playLink,
    changes,
    lines,
    /**
     * Asks once, however much there is to do, and only rings or moves files when it has to. True when somebody has yet to be
     * told of a letter or a question, or when we couldn't find out.
     */
    everyMinute: async (): Promise<boolean> => {
      const due = await changes.tick().catch(report)
      if (due?.hasToRing) await lines.ring('everybody').catch(report)
      if (due?.hasToMove) await links.move().catch(report)
      return due?.hasToTell ?? true
    },
  }
}
