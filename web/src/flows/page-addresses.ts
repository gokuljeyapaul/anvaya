/// <reference types="vite/client" />

const files = import.meta.glob<string>('../copy/answer-page/*.mp3', {
  eager: true,
  import: 'default',
  // Always a file: our own rules let the page play nothing that is written into it.
  query: '?no-inline',
})

/** Where each recording is, by the name of its file. Each design serves its own copy. */
export const PAGE_ADDRESSES: Record<string, string> = Object.fromEntries(
  Object.entries(files).map(([path, address]) => [path.slice(path.lastIndexOf('/') + 1), address]),
)
