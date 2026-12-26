import { contract } from '@anvaya/shared'
import type { Endpoint, EndpointName, ErrorCode } from '@anvaya/shared'

const used = new Set<string>()
const refused = new Set<string>()
/** The id of everything that somebody was ever shown. */
const known = new Set<string>()
const rules = new Set<string>()

const AN_ID = /[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}/g

export const noteRules = (named: string[]) => {
  for (const rule of named) rules.add(rule)
}

export function noteWorked(name: EndpointName, answer: unknown): void {
  used.add(name)
  for (const [id] of JSON.stringify(answer).matchAll(AN_ID)) known.add(id)
}

export function noteRefused(name: EndpointName, input: object, why: ErrorCode): void {
  if (isForSomebodyWhoMayNot(contract[name], input, why)) refused.add(name)
}

/** What was asked for has to be there, or else refusing it says nothing. */
function isForSomebodyWhoMayNot({ access, path }: Endpoint, input: object, why: ErrorCode): boolean {
  const given = new Map<string, unknown>(Object.entries(input))
  if (access.who === 'member') return why === 'not_found' && known.has(String(given.get(access.param)))
  const [, param] = /:(\w+Id)\b/.exec(path) ?? []
  if (param !== undefined) return why === 'not_found' && known.has(String(given.get(param)))
  return WHY[access.who].includes(why)
}

const WHY: Record<Exclude<Endpoint['access']['who'], 'member'>, ErrorCode[]> = {
  signed_in: ['sign_in_required', 'wrong_credentials', 'not_found'],
  // Even those are refused to a phone in a child's hand.
  anyone: ['wrong_credentials', 'link_unusable', 'child_view_open'],
  link_holder: ['link_unusable', 'sign_in_required'],
  invitation_holder: ['link_unusable', 'sign_in_required'],
  invited_member: ['link_unusable', 'sign_in_required'],
  child_view: ['sign_in_required'],
  // As if there were no such address.
  admin: ['not_found'],
  admin_to_be: ['not_found'],
}

const without = (seen: Set<string>) => Object.keys(contract).filter((name) => !seen.has(name))

export const covered = () => ({ rules, neverUsed: without(used), neverRefused: without(refused) })
