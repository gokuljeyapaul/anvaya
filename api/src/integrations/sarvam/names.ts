const MOST_NAMES = 50
const LONGEST_NAME = 64

/** Names that Saaras listens for, as many as it takes. */
export const keyterms = (names: string[]) => names.filter((name) => name.length <= LONGEST_NAME).slice(0, MOST_NAMES)
