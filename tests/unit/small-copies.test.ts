import { expect, it } from 'vitest'
import { createCloudflareCopies } from '../../api/src/integrations/cloudflare'

const PICTURE = new TextEncoder().encode('\u0000\u0000picture')
PICTURE.set([0xff, 0xd8, 0xff])
const filesOf = (bytes: number) => ({
  size: () => Promise.resolve(bytes),
  read: () => Promise.resolve(new Blob([PICTURE]).stream()),
})

/** A film of so many seconds, as we understand Cloudflare's published types. Nobody has seen the real one answer. */
function filmOf(seconds: number) {
  const asked: number[] = []
  const media = {
    input: () => ({
      transform: () => ({
        output: ({ time }: { time: string }) => {
          const at = Number.parseInt(time, 10)
          asked.push(at)
          return {
            response: () => Promise.resolve(at < seconds ? new Response('still') : new Response(null, { status: 400 })),
          }
        },
      }),
    }),
  }
  return { media, asked }
}

it('a picture that nobody can make smaller is looked at as it is, when it is small enough to send', async () => {
  const broken = { input: () => ({ transform: () => ({ output: () => Promise.reject(new Error('Down')) }) }) }
  for (const images of [undefined, broken]) {
    expect(await createCloudflareCopies(filesOf(1000), { images }).smaller('a')).toMatchObject({
      contentType: 'image/jpeg',
    })
    expect(await createCloudflareCopies(filesOf(9_000_000), { images }).smaller('a')).toBeNull()
  }
})

it('a film is seen from its beginning to its end, in 8 stills at most', async () => {
  for (const [seconds, stills] of [
    [4, 1],
    [35, 4],
    [600, 8],
  ] as const) {
    const { media } = filmOf(seconds)
    expect(await createCloudflareCopies(filesOf(1000), { media }).stills('a', 600)).toHaveLength(stills)
  }
  const tooLong = createCloudflareCopies(filesOf(1000), { media: filmOf(700).media })
  expect(await tooLong.stills('a', 600)).toBeNull()
})

it('without Cloudflare no film can be looked at, and one that gives nothing is tried again', async () => {
  expect(await createCloudflareCopies(filesOf(1000), {}).stills('a', 600)).toBeNull()
  const nothing = createCloudflareCopies(filesOf(1000), { media: filmOf(0).media })
  await expect(nothing.stills('a', 600)).rejects.toMatchObject({ failure: { next: 'retry' } })
})
