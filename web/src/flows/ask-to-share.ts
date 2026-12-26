import type { CircleId, Sharing } from '@anvaya/shared'
import { hold } from './held'
import type { Flow } from './held'
import type { ThingFlow } from './thing'

type Asking = { is: 'share'; id: CircleId; sharing: Sharing } | { is: 'take_out'; id: CircleId } | null

export interface AskToShare extends Flow<Asking> {
  /** Who would see it there. */
  look: (circleId: CircleId) => Promise<void>
  askToTakeOut: (circleId: CircleId) => void
  yes: () => Promise<void>
  no: () => void
}

interface AskToShareNeeds {
  lookAtSharing: (circleId: CircleId) => Promise<Sharing | null>
  share: (circleId: CircleId, mark: string | null) => Promise<unknown>
  /** After `share`: it isn't what they said yes to any more. */
  mustLookAgain: () => boolean
}

/** Nothing goes to a circle before they know who would see it there, and nothing leaves one without a question. */
export function createAskToShare({ lookAtSharing, share, mustLookAgain }: AskToShareNeeds): AskToShare {
  const state = hold<Asking>(null)
  const look = async (id: CircleId) => {
    const sharing = await lookAtSharing(id)
    state.set(sharing && { is: 'share', id, sharing })
  }
  return {
    now: state.now,
    watch: state.watch,
    look,
    askToTakeOut(id) {
      state.set({ is: 'take_out', id })
    },
    async yes() {
      const asking = state.now()
      if (!asking) return
      if (asking.is === 'take_out') {
        state.set(null)
        await share(asking.id, null)
        return
      }
      await share(asking.id, asking.sharing.mark)
      if (mustLookAgain()) await look(asking.id)
      else state.set(null)
    },
    no() {
      state.set(null)
    },
  }
}

export const askToShareOf = (flow: ThingFlow) =>
  createAskToShare({
    ...{ lookAtSharing: flow.lookAtSharing, share: flow.share },
    mustLookAgain() {
      const now = flow.now()
      return now.show === 'ready' && now.data.doing.is === 'refused' && now.data.doing.why === 'look_again'
    },
  })
