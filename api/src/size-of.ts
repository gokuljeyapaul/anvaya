/** For people. Nothing for nothing. */
export function sizeOf(bytes: number): string {
  if (bytes === 0) return ''
  const MB = 1024 * 1024
  return bytes < MB ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / MB).toFixed(1)} MB`
}
