import { expect, it } from 'vitest'
import { titleLine } from '../../scripts/integrate/cut.js'
import { toVtt } from '../../scripts/integrate/subtitles.js'

it('has words for the card with the title too, without a number', () => {
  const vtt = toVtt([
    titleLine({ title: 'A family begins', on: 'Meena’s phone' }),
    { n: 1, says: 'She is new here', from: 2600, to: 5000 },
  ])
  expect(vtt).toContain('\n00:00:00.000 --> 00:00:02.600\nA family begins. Meena’s phone\n')
  expect(vtt).toContain('\n1. She is new here\n')
})
