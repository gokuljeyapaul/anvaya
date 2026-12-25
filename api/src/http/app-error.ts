import type { ErrorCode, PersonId } from '@anvaya/shared'

/** The one way for backend code to refuse a request on purpose. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    /** Whom it is about, when the one asking may know. */
    readonly people?: PersonId[],
  ) {
    super(code)
    this.name = 'AppError'
  }
}
