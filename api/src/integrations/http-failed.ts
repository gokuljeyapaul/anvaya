import { AiFailed } from './ports'

/** Says only the status, because the answer itself may quote the story. */
export class HttpFailed extends AiFailed {
  readonly status: number

  constructor(service: string, status: number) {
    // A refused request costs nothing. A server that broke may have done the work first.
    const charged = status < 400 || status >= 500
    const next = status === 402 ? 'wait_for_credits' : 'retry'
    super(`${service}${String(status)}`, { charged, next }, `${service} answered ${String(status)}`)
    this.status = status
  }
}

/** Something else to answer for one status. Every other error goes on. */
export function whenStatus<T>(status: number, answer: () => T): (error: unknown) => T {
  return (error) => {
    if (error instanceof HttpFailed && error.status === status) return answer()
    throw error
  }
}
