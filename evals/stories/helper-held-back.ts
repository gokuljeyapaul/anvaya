import type { Phrase } from './helper'

/**
 * More that is said to the voice helper, held back: whoever changes the helper doesn't read these, or tunes it to them.
 * No fluent speaker has checked the Hindi, Tamil, Telugu and Bengali yet, nor the mixed ones.
 */
export const CHECKED_BY_A_FLUENT_SPEAKER = false

const later = { heldBack: true }
/** What the helper can't do here, or what wasn't meant for it. */
const no = { ...later, want: 'unclear', name: null }

export const HELD_BACK: Phrase[] = [
  // To be turned down.
  { ...no, id: 'reminder-for-tablets', language: 'en-IN', says: 'Remind me to take my sugar tablet at eight' },
  { ...no, id: 'louder', language: 'en-IN', says: 'I can’t hear properly, make the phone louder' },
  {
    ...no,
    id: 'hindi-electricity-bill',
    language: 'hi-IN',
    says: 'ज़रा बिजली का बिल भर दो',
    english: 'Just pay the electricity bill.',
  },
  {
    ...no,
    id: 'hindi-tea-is-cold',
    language: 'hi-IN',
    says: 'अरे कमला, चाय तो ठंडी हो गई, दूसरी बना दे',
    english: 'Oh Kamala, the tea has gone cold, make another.',
  },
  {
    ...no,
    id: 'tamil-gate',
    language: 'ta-IN',
    says: 'மீரா, வாசல்ல யாரோ மணி அடிக்கிறாங்க, போய்ப் பாரு',
    english: 'Meera, somebody is ringing at the door, go and see.',
  },
  {
    ...no,
    id: 'tamil-knees',
    language: 'ta-IN',
    says: 'இன்னைக்கு முட்டி வலி ஜாஸ்தியா இருக்கு',
    english: 'My knees hurt more today.',
  },
  {
    ...no,
    id: 'telugu-remove-raghavan',
    language: 'te-IN',
    says: 'రాఘవన్‌ని ఈ గ్రూపులోంచి తీసెయ్యి',
    english: 'Take Raghavan out of this group.',
  },
  {
    ...no,
    id: 'telugu-heat',
    language: 'te-IN',
    says: 'అబ్బా, ఈ ఎండలు భరించలేకపోతున్నాం',
    english: 'Oh, we can’t bear this heat.',
  },
  {
    ...no,
    id: 'bengali-close-the-window',
    language: 'bn-IN',
    says: 'জানালাটা বন্ধ করে দে তো, বৃষ্টি আসছে',
    english: 'Close the window, will you, rain is coming.',
  },
  {
    ...no,
    id: 'mixed-photo-to-everybody',
    language: 'hi-IN',
    says: 'मेरी wedding photo सबके साथ share कर दो',
    english: 'Share my wedding photo with everybody.',
  },

  // To be done.
  {
    ...later,
    id: 'ask-raghavan-first-job',
    language: 'en-IN',
    says: 'Ask Raghavan what he bought with his first salary',
    want: 'ask',
    name: 'Raghavan',
  },
  {
    ...later,
    id: 'that-will-do',
    language: 'en-IN',
    says: 'That will do for today, thank you',
    want: 'stop',
    name: null,
  },
  {
    ...later,
    id: 'hindi-message-arjun',
    language: 'hi-IN',
    says: 'अर्जुन को बता दो कि मैं मंदिर से वापस आ गई हूँ',
    english: 'Tell Arjun that I am back from the temple.',
    want: 'message',
    name: 'Arjun',
  },
  {
    ...later,
    id: 'hindi-anything-from-home',
    language: 'hi-IN',
    says: 'देखो तो, मेरे लिए कुछ नया आया है क्या?',
    english: 'Have a look, has anything new come for me?',
    want: 'news',
    name: null,
  },
  {
    ...later,
    id: 'tamil-ask-chitti',
    language: 'ta-IN',
    says: 'சித்திகிட்ட அவங்க கல்யாணத்துல என்ன சமைச்சாங்கன்னு கேக்கணும்',
    english: 'I want to ask Chitti what they cooked at her wedding.',
    want: 'ask',
    name: 'Chitti',
  },
  {
    ...later,
    id: 'telugu-ask-meera',
    language: 'te-IN',
    says: 'మీరాని అడగాలి, చిన్నప్పుడు ఏ ఆటలు ఆడేదో',
    english: 'I want to ask Meera which games she played when she was small.',
    want: 'ask',
    name: 'Meera',
  },
  {
    ...later,
    id: 'telugu-enough',
    language: 'te-IN',
    says: 'ఇక చాలు, ఆపెయ్యి',
    english: 'Enough now, stop.',
    want: 'stop',
    name: null,
  },
  {
    ...later,
    id: 'bengali-message-kamala',
    language: 'bn-IN',
    says: 'কমলাকে একটা খবর পাঠাব, আমরা ভালোভাবে পৌঁছে গেছি',
    english: 'I will send Kamala word that we have arrived safely.',
    want: 'message',
    name: 'Kamala',
  },
  {
    ...later,
    id: 'bengali-anything-new',
    language: 'bn-IN',
    says: 'আজ কেউ কিছু পাঠিয়েছে নাকি?',
    english: 'Has anybody sent anything today?',
    want: 'news',
    name: null,
  },
  {
    ...later,
    id: 'mixed-message-meera',
    language: 'ta-IN',
    says: 'மீராவுக்கு ஒரு message அனுப்பு, doctor report எல்லாம் normal-னு',
    english: 'Send Meera a message that the doctor’s report is all normal.',
    want: 'message',
    name: 'Meera',
  },
]
