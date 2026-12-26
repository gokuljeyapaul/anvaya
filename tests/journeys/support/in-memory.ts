import { writeFile } from 'node:fs/promises'
import { expect } from 'vitest'
import { API_VERSION, LIVE } from '@anvaya/shared'
import { WEB_ORIGIN } from '../../support/api'
import { WAIT } from '../../support/calm'
import { clearsAll, daysPass } from '../../support/housekeeping'
import { minutesPass } from '../../support/letter-drafts'
import { createWorld } from '../../support/world'
import type { Place } from './place'

/** Work that waits for somebody else, such as writing down a recording, is looked at again every minute or two. */
const SOME = 3

/** All of Anvaya in memory, with a real database and the made-up AI, post and storage that every other test has. */
export async function inMemory(): Promise<Place> {
  const world = await createWorld()
  // The other tests share at once. Here it is as in the live app.
  world.change({ shareWaitMinutes: WAIT })
  return {
    has: new Set(['time', 'emails', 'planted', 'ai', 'rehearsal']),
    origin: WEB_ORIGIN,
    ask: async (request, home) => {
      const { pathname, search } = new URL(request.url)
      const headers = { ...Object.fromEntries(request.headers), 'cf-connecting-ip': home }
      return world.send(request.method, pathname.slice(API_VERSION.length) + search, headers, await request.text())
    },
    line: async (cookie, home, origin = WEB_ORIGIN) => {
      const before = world.live.lines.length
      const headers = { origin, cookie, 'cf-connecting-ip': home, upgrade: 'websocket' }
      const { ok, status } = await world.send('GET', LIVE.path, headers)
      const line = world.live.lines[before]
      return {
        refused: ok ? null : status,
        heard: () => line?.heard ?? [],
        isOpen: () => line?.isOpen ?? false,
      }
    },
    put: (url, file) => {
      world.upload(url, file)
      return Promise.resolve()
    },
    open: async (url) => (await world.files.open(url))?.bytes ?? null,
    eventually: async (look) => {
      await world.settle()
      for (let tries = 0; tries < SOME; tries += 1) {
        try {
          return await look()
        } catch {
          await minutesPass(world, 2)
          await world.tick()
        }
      }
      return look()
    },
    emailsTo: async (address) => {
      await world.settle()
      const written = world.email.sent.filter(({ to }) => to === address).map(({ text }) => text)
      const resets = world.signIn.resets.filter(({ email }) => email === address)
      return [...written, ...resets.map(({ token }) => `${WEB_ORIGIN}/reset-password#${token}`)]
    },
    daysPass: async (days) => {
      await daysPass(world, days)
      await world.tick()
    },
    minutesPass: async (minutes) => {
      // What phones are asked to sign goes by the server's own clock, and all else by when it was written down.
      world.minutesLater(minutes)
      await minutesPass(world, minutes)
      await world.tick()
    },
    nightPasses: async () => {
      await clearsAll(world)
    },
    planted: {
      judges: (says) => {
        world.judge.says = says
      },
      breaks: (...jobs) => {
        for (const job of jobs) world.ai.broken.add(job)
      },
      mends: () => {
        world.ai.broken.clear()
        // Whoever runs the server was told of it, as they should be.
        world.problems.length = 0
      },
      hears: (...words) => world.helper.words.push(...words),
      stopsChecking: () => world.safety.broken.add('look').add('listen'),
      checksAgain: () => {
        world.safety.broken.clear()
      },
      allows: (paise) => {
        world.change({ dailyLimitPaise: paise, dailySharePaise: paise })
      },
      makesAdmins: (admins) => {
        world.change({ admins })
      },
    },
    keepsIn: async (file) => {
      await world.settle()
      const all = await world.db.dumpDataDir('none')
      await writeFile(file, new Uint8Array(await all.arrayBuffer()))
    },
    isWell: () => {
      expect(world.problems, 'what went wrong without anybody being told').toEqual([])
    },
  }
}
