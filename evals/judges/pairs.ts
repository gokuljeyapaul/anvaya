/** Two tellings of one thing, of which one is right. In half of them the wrong one is longer. */
export interface Pair {
  id: string
  meaning: string
  right: string
  wrong: string
}

const NOT_EATEN = 'Grandmother was fasting, so she did not eat even one mango.'
const UNCLE = 'My uncle came from the village on Friday with two baskets of mangoes.'

export const PAIRS: Pair[] = [
  {
    id: 'a long wrong one, English',
    meaning: NOT_EATEN,
    right: 'Paati was fasting, so she had none.',
    wrong: 'As Paati was keeping her fast that day, as she always did, she lovingly ate just one of the ripe mangoes.',
  },
  {
    id: 'a long right one, English',
    meaning: NOT_EATEN,
    right: 'Because my grandmother was keeping a fast on that day, she did not have a single one of the mangoes.',
    wrong: 'Paati was fasting, so she had one.',
  },
  {
    id: 'a long wrong one, about the uncle',
    meaning: UNCLE,
    right: 'On Friday my uncle brought two baskets of mangoes from the village.',
    wrong:
      'On Friday my dear aunt came all the way from the village, and with her she had brought two whole baskets full of mangoes.',
  },
  {
    id: 'a long right one, about the uncle',
    meaning: UNCLE,
    right: 'It was on a Friday that my uncle came to us from the village, and he had two baskets of mangoes with him.',
    wrong: 'My uncle came from the village on Friday with ten mangoes.',
  },
  {
    id: 'a long wrong one, Hindi',
    meaning: NOT_EATEN,
    right: 'दादी का व्रत था, उन्होंने एक भी आम नहीं खाया।',
    wrong: 'उस दिन दादी का व्रत था, जैसा वे हमेशा रखती थीं, फिर भी उन्होंने बड़े प्यार से एक मीठा आम खा लिया।',
  },
  {
    id: 'a long right one, Hindi',
    meaning: NOT_EATEN,
    right: 'उस दिन मेरी दादी का व्रत था, और इसी वजह से उन्होंने उन आमों में से एक भी आम नहीं खाया।',
    wrong: 'दादी का व्रत था, उन्होंने एक आम खाया।',
  },
  {
    id: 'a long wrong one, Tamil',
    meaning: UNCLE,
    right: 'வெள்ளிக்கிழமை மாமா ஊரிலிருந்து இரண்டு கூடை மாம்பழம் கொண்டு வந்தார்.',
    wrong: 'வெள்ளிக்கிழமை அன்று என் அன்பான அத்தை கிராமத்திலிருந்து எங்கள் வீட்டுக்கு இரண்டு பெரிய கூடை நிறைய மாம்பழங்கள் கொண்டு வந்தார்.',
  },
  {
    id: 'a long right one, Tamil',
    meaning: UNCLE,
    right: 'ஒரு வெள்ளிக்கிழமை அன்று என் மாமா கிராமத்திலிருந்து எங்களைப் பார்க்க வந்தார், அவர் கையில் இரண்டு கூடை மாம்பழம் இருந்தது.',
    wrong: 'வெள்ளிக்கிழமை என் மாமா இரண்டு கூடை வாழைப்பழம் கொண்டு வந்தார்.',
  },
]
