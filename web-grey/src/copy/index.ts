/// <reference types="vite/client" />
import { speakIn } from '../../../web/src/flows'
import { en, forLinks } from './en'

const ADDRESSES = import.meta.glob<string>('./languages/*.json', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
})

/** `useWords` for its words, and `useLanguage` for the globe and wherever `langs` or `tag` are needed too. */
export const { useWords, useLanguage } = speakIn(en, ADDRESSES, forLinks)
/** All words in one language, for what isn't a component and gets them handed in. */
export type Said = ReturnType<typeof useWords>
