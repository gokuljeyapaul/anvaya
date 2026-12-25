/**
 * What was said, whatever its capitals, stops and spaces. A question mark stays, because "Yes?" isn't a yes.
 */
export const plain = (words: string) =>
  words
    .normalize('NFC')
    .toLowerCase()
    .replaceAll(/[\u200b-\u200d]/gu, '')
    .replaceAll(/(?![?？؟])\p{P}/gu, ' ')
    .replaceAll(/\s+/gu, ' ')
    .trim()
