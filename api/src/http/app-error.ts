import type { ErrorCode } from '@anvaya/shared'

/** The one way for backend code to refuse a request on purpose. */
export class AppError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code)
    this.name = 'AppError'
  }
}
