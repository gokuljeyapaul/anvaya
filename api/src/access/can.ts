/** The only privacy check. No screen or module makes its own decision. */
export type Action = 'ask' | 'answer' | 'hear' | 'share' | 'invite' | 'delete'

/** `link` holds a private question link: it is not a sign-in. */
export type Caller =
  { kind: 'member'; personId: string } | { kind: 'link'; personId: string; threadId: string } | { kind: 'stranger' }

export interface Thing {
  kind: 'circle' | 'thread' | 'turn' | 'word'
  id: string
}

/** Says no to everything until each rule is written alongside its test. */
export function can(_caller: Caller, _action: Action, _thing: Thing): boolean {
  return false
}
