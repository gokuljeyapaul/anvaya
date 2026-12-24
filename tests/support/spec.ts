/** Check numbers such as "3.2", in the order they appear. */
export function specChecks(markdown: string): string[] {
  return [...markdown.matchAll(/^- \*\*(\d+\.\d+)\*\* /gm)].flatMap((match) => match[1] ?? [])
}
