/**
 * How a design writes its words, so that they can be translated. It imports nothing, because the script that has them
 * translated reads the same files.
 */

/** One sentence for each way a language counts. `one` without `{count}` is said only of exactly one. */
export type Forms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }

/** What can be filled in. A function gets the language of the sentence, such as for a day or a country. */
export type Value = string | number | readonly string[] | ((tag: string) => string)

declare const NAMES: unique symbol
export interface Message<Names extends string = string> {
  $say: string | Forms
  /** Only for the types. */
  [NAMES]?: Names
}
export interface ByPeople<Said extends Copy = Copy> {
  $byPeople: Said
}
export type Copy = string | Message | ByPeople | readonly Copy[] | { readonly [key: string]: Copy }

type NamesIn<Text> = Text extends `${string}{${infer Name}}${infer Rest}` ? Name | NamesIn<Rest> : never
type NamesOf<Text extends string | Forms> = Text extends string ? NamesIn<Text> : NamesIn<Text[keyof Text]> | 'count'

/** A sentence with something to fill in: `say('{from} invites you')`, or `say({ one: 'Only you', other: '{count} people' })`. */
export const say = <const Text extends string | Forms>(text: Text): Message<NamesOf<Text>> => ({ $say: text })

/**
 * Words that no machine ever translates: help, consent, privacy, what is checked for harm or held, reporting, and what
 * children may do. They stay English until a fluent person has translated and checked them.
 */
export const byPeople = <Said extends Copy>(said: Said): ByPeople<Said> => ({ $byPeople: said })

/** What the screens get: a plain sentence, or a call that fills it in. */
export type Words<Of> =
  Of extends Message<infer Names>
    ? (values: { [Name in Names]: Name extends 'count' ? number : Value }) => string
    : Of extends ByPeople<infer Said>
      ? Words<Said>
      : Of extends string
        ? string
        : { [Key in keyof Of]: Words<Of[Key]> }

/** For each sentence the `lang` to set on it, or undefined where it is in the language of the page. */
export type Langs<Of> = Of extends Message
  ? string | undefined
  : Of extends ByPeople<infer Said>
    ? Langs<Said>
    : Of extends string
      ? string | undefined
      : { [Key in keyof Of]: Langs<Of[Key]> }
