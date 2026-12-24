/** SQL that writes a time as ISO 8601 in UTC, the way the contract expects it. */
export function isoTime(column: string): string {
  return `to_char(${column} at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`
}
