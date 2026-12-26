import { Component } from 'react'
import type { ReactNode } from 'react'
import { NotNow } from './page'

/** A mistake of ours in one page would leave the whole screen empty. This says so, and offers to begin again. */
export class IfItBreaks extends Component<{ children: ReactNode }, { isBroken: boolean }> {
  override state = { isBroken: false }

  static getDerivedStateFromError() {
    return { isBroken: true }
  }

  override render() {
    if (!this.state.isBroken) return this.props.children
    return (
      <NotNow
        show="failed"
        again={() => {
          window.location.reload()
        }}
      />
    )
  }
}
