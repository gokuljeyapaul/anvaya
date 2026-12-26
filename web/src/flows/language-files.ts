import { Language } from '@anvaya/shared'
import type { LanguageFile } from './words'

/** By the name of each file, such as `languages/ta-IN.json`. Fetched, because an import that failed once may never work again. */
export function filesAt(addresses: Record<string, string>, get: typeof fetch) {
  const byLanguage = new Map(
    Object.entries(addresses).flatMap(([path, address]) => {
      const language = Language.safeParse(/([^/]+)\.json$/u.exec(path)?.[1])
      return language.success ? [[language.data, address] as const] : []
    }),
  )
  return {
    offered: [...byLanguage.keys()],
    async load(language: Language): Promise<LanguageFile> {
      const response = await get(byLanguage.get(language) ?? '')
      if (!response.ok) throw new Error('The words of this language are not there')
      const file = (await response.json()) as Partial<LanguageFile> | null
      // Such as the page of a hotel's Wi-Fi.
      if (file?.language !== language) throw new Error('This is something else')
      return file as LanguageFile
    },
  }
}
