/// <reference types="vite/client" />
import { speakIn } from '../../../web/src/flows'
import { en as shared, forLinks } from '../../../web-grey/src/copy/en'
import { first } from './first'

/** The words of the grey design, so that they are translated and read by a person only once. */
export const en = { ...shared, ...first }

const ADDRESSES = import.meta.glob<string>('../../../web-grey/src/copy/languages/*.json', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
})

/** Set in `vite.config.ts`. Nothing is offered when nobody says that it may be. */
const offered = (import.meta.env.OFFERED_LANGUAGES ?? []) as string[]
const OFFERED = Object.fromEntries(
  Object.entries(ADDRESSES).filter(([path]) => offered.some((file) => path.endsWith(`/${file}`))),
)

export const { useWords, useLanguage } = speakIn(en, OFFERED, forLinks)
export type Said = ReturnType<typeof useWords>
