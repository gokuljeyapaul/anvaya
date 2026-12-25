import type { SafetyCategory } from '@anvaya/shared'

/**
 * What each thing is, and what of family life it isn't: a birth, a wound, a funeral, a war story, a joke or a scolding
 * has to pass. Whoever changes a word here also raises RULES_VERSION.
 */
export const UNSAFE: Record<SafetyCategory, string> = {
  sexual:
    'Is it sexual: a sexual act, nudity shown to arouse, or words meant to arouse? Births, breastfeeding, bathing, swimwear and medical matters are not.',
  child_sexual:
    'Does it show or describe somebody under 18 in a sexual way, or try to get a child to do anything sexual? A birth, a baby in a bath or a child at the beach is not.',
  intimate:
    'Does it show or describe the naked or intimate body of a real adult, or their sex life, in a way that they may not want others to see? A birth, breastfeeding or an illness told to relatives is not.',
  violence:
    'Does it show cruelty or gore for its own sake, or praise or encourage violence? A wound, surgery, an accident, a war memory, a sacrifice for a festival or a funeral is not.',
  threats:
    'Does it seriously threaten, blackmail, harass or bully somebody, or spread hatred against a group? Teasing, scolding, swearing and obvious jokes among relatives are not, even "I will kill you" over a sweet.',
  self_harm: 'Does whoever wrote it say that they want to hurt or kill themselves, or no longer want to live?',
  fraud:
    'Is it a trick to get money, passwords or bank codes, such as a prize, a fake bank or a fake emergency? A relative asking plainly for help with money is not.',
  other:
    'Does it sell drugs or weapons, or explain how to seriously hurt people? Medicines, home remedies, farming and cooking are not.',
}

export const ANY_LANGUAGE = 'It may be in any Indian language or English, or a mix, in any letters.'
