export interface Kept {
  contentType: string
  size: number
  /** From one byte up to, but not including, another. */
  read: (from: number, to: number) => ReadableStream<Uint8Array<ArrayBuffer>>
}

export interface NewFile {
  path: string
  contentType: string
  content: ReadableStream<Uint8Array<ArrayBuffer>>
}

/** Where the bytes of our files are. Paths have been checked before they get here. */
export interface Shelf {
  find: (path: string) => Promise<Kept | null>
  /** The file appears whole or not at all. False when something is already there and may not be replaced. */
  keep: (file: NewFile, replace: boolean) => Promise<boolean>
  remove: (path: string) => Promise<void>
}
