import type { Circle } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { send } from './circles'
import { circlesOf } from './circles-at-home'
import { everyPage, seeTimeline } from './timelines'

/** Says that they have opened it. */
export const markSeen = (call: Call, kind: string, id: string) => send<object>(call, 'markSeen', { what: { kind, id } })
/** What their own timeline says of it. Undefined when it isn't there. */
export async function isNew(call: Call, id: string): Promise<boolean | undefined> {
  const pages = await everyPage((paging) => seeTimeline(call, paging), {})
  return pages.flatMap(({ items }) => items).find((one) => one.id === id)?.isNew
}
/** Whether that circle lights up at home. */
export const hasNew = async (call: Call, { id }: Pick<Circle, 'id'>) =>
  (await circlesOf(call)).find((one) => one.id === id)?.hasNew
