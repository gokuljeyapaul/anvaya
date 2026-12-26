import { LINE_CLOSED, LIVE } from '@anvaya/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { MOST_LINES } from '../../api/src/integrations/live/switchboard'
import { madeUpLines } from '../support/lines'
import type { Lines } from '../support/lines'

let lines: Lines
beforeEach(() => {
  lines = madeUpLines()
})

describe('the lines of one person', () => {
  it('all hear a ring, once each, and one that breaks doesn’t stop the others', () => {
    const [broken, one, other] = [lines.plugs(), lines.plugs(), lines.plugs('tablet')]
    broken.send = () => {
      throw new Error('gone')
    }
    lines.board().ring()
    expect([one.heard, other.heard]).toEqual([[LIVE.ring], [LIVE.ring]])
  })

  it('are never too many: the oldest makes room', () => {
    const all = Array.from({ length: MOST_LINES + 1 }, () => {
      lines.later(1000)
      return lines.plugs()
    })
    expect(all.map(({ closed }) => closed)).toEqual([LINE_CLOSED.again, ...Array<null>(MOST_LINES).fill(null)])
  })

  it('end for one phone, for every other phone, or for all', () => {
    const [phone, tablet, laptop] = [lines.plugs('phone'), lines.plugs('tablet'), lines.plugs('laptop')]
    lines.board().hangUp({ session: 'laptop' })
    expect([phone.closed, tablet.closed, laptop.closed]).toEqual([null, null, LINE_CLOSED.signedOut])
    lines.board().hangUp({ allBut: 'phone' })
    expect([phone.closed, tablet.closed]).toEqual([null, LINE_CLOSED.signedOut])
    lines.board().hangUp('all')
    expect(phone.closed).toBe(LINE_CLOSED.signedOut)
  })

  it('end when their time has come, and hear nothing after that even if nobody woke up in time', () => {
    const [soon, later] = [lines.plugs('phone', 1000), lines.plugs('tablet', 5000)]
    expect(lines.board().endOld()).toBe(lines.now() + 1000)
    lines.later(1000)
    lines.board().ring()
    expect(soon).toMatchObject({ heard: [], closed: LINE_CLOSED.again })
    expect(later.heard).toEqual([LIVE.ring])
    expect(lines.board().endOld()).toBe(lines.now() + 4000)
    lines.later(4000)
    expect(lines.board().endOld()).toBeNull()
    expect(later.closed).toBe(LINE_CLOSED.again)
  })
})
