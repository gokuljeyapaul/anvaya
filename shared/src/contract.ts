import type { z } from 'zod'
import { accounts } from './contract/accounts'
import { changes } from './contract/changes'
import { admin } from './contract/admin'
import { children } from './contract/children'
import { circles } from './contract/circles'
import { gatherings } from './contract/gatherings'
import { helper } from './contract/helper'
import { letters } from './contract/letters'
import { limits } from './contract/limits'
import { media } from './contract/media'
import { memories } from './contract/memories'
import { parents } from './contract/parents'
import { passkeys } from './contract/passkeys'
import { safety } from './contract/safety'
import { stories } from './contract/stories'
import { tags } from './contract/tags'
import { timelines } from './contract/timelines'
import { voices } from './contract/voices'

/** Every request the interface can make. The backend and the web client are both built from this. */
export const contract = {
  ...accounts,
  ...changes,
  ...children,
  ...parents,
  ...circles,
  ...tags,
  ...gatherings,
  ...helper,
  ...letters,
  ...limits,
  ...media,
  ...memories,
  ...passkeys,
  ...admin,
  ...safety,
  ...stories,
  ...timelines,
  ...voices,
}

export type Contract = typeof contract
export type EndpointName = keyof Contract
export type Input<K extends EndpointName> = z.output<Contract[K]['input']>
export type RequestInput<K extends EndpointName> = z.input<Contract[K]['input']>
export type Output<K extends EndpointName> = z.output<Contract[K]['output']>
