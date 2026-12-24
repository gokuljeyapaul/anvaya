/** The only puppets a scene may use. */
export const PEOPLE = ['child', 'father', 'mother', 'grandmother', 'grandfather'] as const
export const PLACES = ['home', 'school', 'village_street', 'temple', 'riverbank'] as const
export const OBJECTS = [
  'murukku',
  'tooth',
  'tree',
  'lamp',
  'bicycle',
  'letter',
  'cow',
  'tortoise',
  'hare',
  'rain',
] as const
export const ACTIONS = ['enter', 'talk', 'eat', 'laugh', 'cry', 'surprise', 'grow', 'vanish'] as const
