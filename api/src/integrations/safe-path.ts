/** Our own paths are only letters, numbers, dashes and slashes. One that isn't could lead somewhere else. */
export function safe(path: string): string {
  if (!/^[\w-]+(?:\/[\w-]+)*$/.test(path)) throw new Error('Not a path to a file')
  return path
}
