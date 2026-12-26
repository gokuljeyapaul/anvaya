const AN_ID = /[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}/gi

/**
 * All that an answer says, with its field names, and "<id>" for each id. For short secrets such as the age group "4-6",
 * which an id can hold by chance. Look for ids and other long secrets in the answer as it is.
 */
export const withoutIds = (answer: unknown): string => JSON.stringify(answer).replaceAll(AN_ID, '<id>')
