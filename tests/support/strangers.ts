import type { Circle } from '@anvaya/shared'
import { newPerson, relativeIn, startAlone } from './circles'
import type { Someone } from './circles'
import { sends } from './media'
import { must } from './people'
import { badPicture, picturePost } from './safety'
import type { SafeFamily } from './safety'
import { writes } from './timelines'

export interface Strangers {
  lakshmi: Someone
  ravi: Someone
  circle: Circle
  /** The same picture as somebody else's, from Lakshmi. */
  share: (seen: string) => Promise<string>
}

/** Two more, in a circle of their own, who know nobody in the family. */
export async function strangersTo({ world }: Pick<SafeFamily, 'world'>): Promise<Strangers> {
  const lakshmi = await newPerson(world, 'Lakshmi')
  const circle = must(await startAlone(lakshmi.call, 'Choir'))
  const ravi = await relativeIn(world, circle, 'Ravi')
  const share = async (seen: string) => {
    const mediaId = await sends(world, lakshmi.call, badPicture(seen), { contentType: 'image/jpeg' })
    return writes(lakshmi.call, 'Good morning', [circle], { mediaIds: [mediaId] })
  }
  return { lakshmi, ravi, circle, share }
}

/** One picture in both circles, which only one person has reported in the family's. */
export async function sharedTwice(family: SafeFamily, seen: string) {
  const strangers = await strangersTo(family)
  const theirs = await strangers.share(seen)
  const { postId: ours } = await picturePost(family, seen)
  await family.world.settle()
  family.world.safety.asked = []
  return { strangers, ours, theirs }
}
