import type { HelperItem, Language } from '@anvaya/shared'
import type { Kind } from './conversations'

type ItemKind = HelperItem['kind']

/** Everything the helper can say. Written by us, and only names are filled in. */
interface Sentences {
  hello: string
  notUnderstood: string
  cannot: string
  news: (count: number, first: string[]) => string
  noNews: string
  item: (kind: ItemKind, from: string | null) => string
  opens: (item: string) => string
  nothingFrom: (name: string) => string
  forWhom: string
  which: (name: string) => string
  record: (kind: Kind, to: string) => string
  shallISend: (kind: Kind, to: string) => string
  notClear: (kind: Kind, to: string) => string
  sent: (to: string) => string
  notSent: string
  goodbye: string
  tomorrow: string
  tapToSend: (kind: Kind, to: string) => string
}

const ENGLISH: Sentences = {
  hello:
    'Hello. I am a computer, and I can help you here. Ask me for news, or to play something, ask a question or send a message.',
  notUnderstood: 'I did not understand. You can ask for news, play something, ask a question or send a message.',
  cannot: "I can't do that here. You can ask for news, play something, ask a question or send a message.",
  news: (count, first) =>
    `You have ${String(count)} new: ${first.join(', ')}${count > first.length ? ', and more' : ''}. Which one shall I play?`,
  noNews: 'There is nothing new.',
  item: (kind, from) => `a ${kind} from ${from ?? 'someone who has left'}`,
  opens: (item) => `Here is ${item}.`,
  nothingFrom: (name) => `There is nothing new from ${name}.`,
  forWhom: 'Who is it for? Press the button and say their name.',
  which: (name) => `There is more than one ${name}. Which one do you mean?`,
  record: (kind, to) => `Now record your ${kind === 'question' ? 'question' : 'message'} for ${to}.`,
  shallISend: (kind, to) =>
    `This is your ${kind === 'question' ? 'question' : 'message'} for ${to}. Listen to it. Shall I send it? Say yes or no.`,
  notClear: (kind, to) =>
    `I have not sent your ${kind === 'question' ? 'question' : 'message'} for ${to}. Shall I send it? Say only yes or no.`,
  sent: (to) => `I sent it to ${to}. Is there anything else?`,
  notSent: 'I did not send it. Is there anything else?',
  goodbye: 'Goodbye.',
  tomorrow: 'We have talked a lot today, and I will be happy to help again tomorrow. All the buttons still work.',
  tapToSend: (kind, to) =>
    `I have not sent your ${kind === 'question' ? 'question' : 'message'} for ${to}. I can listen again tomorrow. To send it now, tap yes.`,
}

const TAMIL_ITEMS: Record<ItemKind, string> = {
  question: 'ஒரு கேள்வி',
  story: 'ஒரு கதை',
  reply: 'ஒரு பதில்',
  letter: 'ஒரு கடிதம்',
}
const tamilFor = (kind: Kind) => (kind === 'question' ? 'உங்கள் கேள்வி' : 'உங்கள் செய்தி')

/** Names stand alone, so that none needs an ending. Somebody fluent should check these. */
const TAMIL: Sentences = {
  hello:
    'வணக்கம். நான் ஒரு கணினி, உங்களுக்கு உதவுவேன். புதிய செய்தி உண்டா என்று கேட்கலாம், எதையாவது கேட்கலாம், கேள்வி கேட்கலாம், செய்தி அனுப்பலாம்.',
  notUnderstood: 'எனக்குப் புரியவில்லை. புதிய செய்தி உண்டா என்று கேட்கலாம், கேள்வி கேட்கலாம், செய்தி அனுப்பலாம்.',
  // Not checked by anybody fluent yet.
  cannot: 'அதை என்னால் இங்கே செய்ய முடியாது. புதிய செய்தி உண்டா என்று கேட்கலாம், கேள்வி கேட்கலாம், செய்தி அனுப்பலாம்.',
  news: (count, first) =>
    `புதியவை ${String(count)}: ${first.join(', ')}${count > first.length ? ', இன்னும் சில' : ''}. எதைக் கேட்க வேண்டும்?`,
  noNews: 'புதிதாக எதுவும் இல்லை.',
  item: (kind, from) => `${from ?? 'விலகிய ஒருவர்'}: ${TAMIL_ITEMS[kind]}`,
  opens: (item) => `இதோ. ${item}.`,
  nothingFrom: (name) => `${name}: புதிதாக எதுவும் இல்லை.`,
  forWhom: 'யாருக்கு? பொத்தானை அழுத்தி, பெயரைச் சொல்லுங்கள்.',
  which: (name) => `${name} என்ற பெயரில் ஒருவருக்கு மேல் இருக்கிறார்கள். யாரைச் சொல்கிறீர்கள்?`,
  record: (kind, to) => `${to} என்பவருக்கு ${tamilFor(kind)}. இப்போது பதிவு செய்யுங்கள்.`,
  shallISend: (kind, to) =>
    `${to} என்பவருக்கு ${tamilFor(kind)}. கேட்டுப் பாருங்கள். அனுப்பலாமா? ஆமாம் அல்லது வேண்டாம் என்று சொல்லுங்கள்.`,
  notClear: (kind, to) =>
    `${to} என்பவருக்கு ${tamilFor(kind)} இன்னும் அனுப்பவில்லை. அனுப்பலாமா? ஆமாம் அல்லது வேண்டாம் என்று மட்டும் சொல்லுங்கள்.`,
  sent: (to) => `${to} என்பவருக்கு அனுப்பிவிட்டேன். வேறு ஏதாவது வேண்டுமா?`,
  notSent: 'அனுப்பவில்லை. வேறு ஏதாவது வேண்டுமா?',
  goodbye: 'போய் வருகிறேன்.',
  tomorrow: 'இன்று நிறையப் பேசிவிட்டோம். நாளை மீண்டும் உதவுகிறேன். எல்லாப் பொத்தான்களும் வேலை செய்யும்.',
  tapToSend: (kind, to) =>
    `${to} என்பவருக்கு ${tamilFor(kind)} இன்னும் அனுப்பவில்லை. நாளை மீண்டும் பேசலாம். இப்போதே அனுப்ப, ஆமாம் என்ற பொத்தானை அழுத்துங்கள்.`,
}

const IN: Partial<Record<Language, Sentences>> = { 'ta-IN': TAMIL }

/** In English until somebody has written, and checked, the ones for their language. */
export function sentencesFor(language: Language): { language: Language; say: Sentences } {
  const say = IN[language]
  return say ? { language, say } : { language: 'en-IN', say: ENGLISH }
}
