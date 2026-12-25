import { UnusableAnswer } from './chat'

/** JavaScript's own error quotes the text it could not read, which may be the story. */
export async function jsonFrom(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown
  } catch (error) {
    throw error instanceof SyntaxError ? new UnusableAnswer() : error
  }
}
