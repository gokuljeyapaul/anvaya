/// <reference types="vite/client" />
import { speakIn } from '../flows'
import { en, forLinks } from './en'

const ADDRESSES = import.meta.glob<string>('./languages/*.json', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
})

export const { useWords, useLanguage } = speakIn(en, ADDRESSES, forLinks)
