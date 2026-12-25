const NOT_PLAIN_POSTGRES: [what: string, pattern: RegExp][] = [
  ['an extension', /\bcreate\s+extension\b/i],
  ['a Supabase schema', /(?<![\w.])"?(?:auth|storage|extensions)"?\s*\.\s*["\w]/i],
  ['a Supabase schema', /\bschema\s+(?:if\s+not\s+exists\s+)?"?(?:auth|storage|extensions)\b/i],
  ['a Supabase schema', /\bsearch_path\b[^;]*\b(?:auth|storage|extensions)\b/i],
  ['a Supabase role', /\b(?:anon|authenticated|service_role|supabase_\w+)\b/i],
  ['a Supabase service', /\b(?:pg_cron|pg_net|cron\s*\.\s*\w+|net\s*\.\s*http_\w+)\b/i],
]

/** What in a migration would stop it running on any other Postgres. Comments may mention anything. */
export function notPortable(sql: string): string[] {
  const code = withoutComments(sql)
  return [...new Set(NOT_PLAIN_POSTGRES.filter(([, pattern]) => pattern.test(code)).map(([what]) => what))]
}

/** Text in quotes is kept, because it can be run as SQL. A "--" inside it is not a comment. */
function withoutComments(sql: string): string {
  let code = ''
  let depth = 0
  for (const [part] of sql.matchAll(/'(?:[^']|'')*'|"[^"]*"|--[^\n]*|\/\*|\*\/|[\s\S]/g)) {
    if (part === '/*') depth += 1
    else if (part === '*/' && depth > 0) depth -= 1
    else if (depth === 0) code += part.startsWith('--') ? ' ' : part
  }
  return code
}
