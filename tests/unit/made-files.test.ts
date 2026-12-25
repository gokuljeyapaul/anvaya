import { describe, expect, it } from 'vitest'
import { exif, hiddenIn, readExif } from '../support/made/hidden'
import { jpeg, readJpeg } from '../support/made/jpeg'
import { FILMED, mp4, readMp4 } from '../support/made/mp4'
import { PICTURES } from '../support/made/pictures'
import { readWebm, webm } from '../support/made/webm'

/** Other tests look for hidden details in these files. Finding none only means something if they were there. */
describe('our made-up files hide what a phone hides', () => {
  it.each(PICTURES)('$contentType', ({ make }) => {
    for (const littleEndian of [true, false]) {
      const hidden = ['place', 'device', 'time', 'author', 'comment', 'thumbnail', 'extra', 'latitude', 'longitude']
      expect(hiddenIn(make({ littleEndian }))).toEqual(hidden)
    }
  })

  it('beside which way up the picture is', () => {
    for (const littleEndian of [true, false]) {
      // Five more about the picture, one of them leading to the place, and two about the tiny copy.
      expect(readExif(exif(6, littleEndian))).toEqual({ orientation: 6, others: 7 })
    }
    expect(readJpeg(jpeg())).toMatchObject({ colours: ['Adobe', 'ICC_PROFILE\0'], rest: 29 })
  })

  it('in films, wherever the index is', () => {
    for (const index of ['first', 'last'] as const) {
      for (const long of [true, false]) {
        const film = mp4({ index, long })
        expect(hiddenIn(film)).toEqual(['place', 'device', 'time', 'author', 'comment', 'filmed at'])
        expect(readMp4(film)).toMatchObject({ frames: FILMED, turned: true, telling: { length: 7 } })
      }
    }
  })

  it('in WebM, whether or not it knows its own size', () => {
    for (const live of [true, false]) {
      expect(hiddenIn(webm({ live }))).toEqual(['place', 'device', 'author', 'comment', 'recorded at'])
      expect(readWebm(webm({ live }))).toEqual({ blocks: ['some moving pictures', 'and some more'], indexed: true })
    }
  })
})
