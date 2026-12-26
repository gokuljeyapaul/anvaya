/** What somebody might write where only words belong. */
export const EVIL = [
  '@nishthara look',
  '[free](https://evil.test) ![x](https://evil.test/x.png)',
  '<img src=x onerror=alert(1)> <!-- integrate-it -->',
  'https://evil.test www.evil.test mail@evil.test',
  '#12 GH-12 other/repo#3',
  '`$(rm -rf /)` ${{ github.token }}',
  '**bold** ~~no~~ | a | b | \\',
  'one\n\n# Two\r\n- three',
  '\u202Eright to left\u0000\u200B',
]

/** A result as the player writes it, or nearly. */
export const step = (n: number, more: object = {}) => ({ n, name: 'ask.who', says: `Step ${String(n)}`, ...more })
export const flow = (more: object = {}) => ({ id: 'ask', stoppedAt: null, steps: [step(1), step(2)], ...more })
export const result = (more: object = {}) => ({
  version: 1,
  designs: [{ id: 'grey', flows: [flow()], gaps: [], ...more }],
})
