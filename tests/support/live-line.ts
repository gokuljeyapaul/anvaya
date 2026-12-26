import { LIVE } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import type { FakeLine } from '../../api/src/integrations/fake'
import type { World } from './world'

export interface Connected {
  status: number
  /** What our own error says, if it is one. */
  code: string | null
  /** The open screen, when it was let in. */
  line: FakeLine | null
}

/** An open screen asks for its live line, as a browser would: with its cookies, and saying which website it is on. */
export async function connects(world: World, call: Call, headers: Record<string, string> = {}): Promise<Connected> {
  const before = world.live.lines.length
  const said = await world.send('GET', LIVE.path, {
    connection: 'Upgrade',
    upgrade: 'websocket',
    cookie: world.cookiesOf(call),
    'cf-connecting-ip': '203.0.113.7',
    ...headers,
  })
  const text = await said.text()
  const code = text === '' ? null : ((JSON.parse(text) as { code?: string }).code ?? null)
  return { status: said.status, code, line: world.live.lines[before] ?? null }
}

/** The same, for somebody who has to be let in. */
export async function opensLine(world: World, call: Call): Promise<FakeLine> {
  const { status, code, line } = await connects(world, call)
  if (!line) throw new Error(`No live line: ${String(status)} ${code ?? ''}`)
  return line
}

/** How often this screen was told to ask since the last time somebody looked. */
export function rings(line: FakeLine): () => number {
  let known = line.heard.length
  return () => {
    const more = line.heard.length - known
    known = line.heard.length
    return more
  }
}
