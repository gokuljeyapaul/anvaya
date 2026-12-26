import { ESLint } from 'eslint'
import ts from 'typescript-eslint'
import { describe, expect, it } from 'vitest'
import { boundaries } from '../../eslint.boundaries.js'

const eslint = new ESLint({
  overrideConfigFile: true,
  overrideConfig: [{ files: ['**/*.{ts,tsx}'], languageOptions: { parser: ts.parser } }, ...boundaries],
})

async function allows(filePath: string, imported: string) {
  const [result] = await eslint.lintText(`import '${imported}'\n`, { filePath })
  return result?.errorCount === 0
}

describe('folder boundaries', () => {
  it.each([
    ['shared/src/story.ts', 'zod'],
    ['shared/src/story.ts', './puppets'],
    ['api/src/core/stories/index.ts', '@anvaya/shared'],
    ['api/src/core/stories/index.ts', '../../integrations/ports'],
    ['api/src/core/stories/index.ts', '../circles'],
    ['api/src/core/stories/index.ts', './rules'],
    ['api/src/jobs/index.ts', '../integrations/ports'],
    ['api/src/integrations/sarvam/speech.ts', '../ports'],
    ['web/src/screens/ask/index.ts', '../../api/client'],
    ['web-grey/src/screens/ask.tsx', '../../../web/src/flows'],
    ['web-grey/src/copy/en.ts', '../../../web/src/flows/say'],
    ['web-grey/src/copy/en.ts', '../../../web/src/flows/same-words'],
    ['web-lamp/src/screens/ask.tsx', '../../../web/src/flows'],
    ['web-lamp/src/copy/en.ts', '../../../web-grey/src/copy/en'],
  ])('%s may import %s', async (file, imported) => {
    expect(await allows(file, imported)).toBe(true)
  })

  it.each([
    ['shared/src/story.ts', 'hono', 'agreements must not depend on a framework'],
    ['shared/src/story.ts', '../../api/src/access/can', 'agreements depend on nothing else'],
    ['api/src/core/stories/index.ts', '../../integrations/sarvam/speech', 'core never knows a vendor'],
    ['api/src/core/stories/index.ts', '@supabase/supabase-js', 'core never knows a vendor'],
    ['api/src/core/stories/index.ts', 'hono', 'core never knows about HTTP'],
    ['api/src/core/stories/index.ts', '../../http/create-app', 'core never knows about HTTP'],
    ['api/src/core/stories/index.ts', '../circles/rules', 'modules use each other through the front door'],
    ['api/src/access/can.ts', '../integrations/supabase', 'privacy never knows a vendor'],
    ['api/src/jobs/index.ts', '../integrations/sarvam/speech', 'jobs never know a vendor'],
    ['api/src/integrations/sarvam/speech.ts', '../../core/stories', 'adapters never call the core'],
    ['api/src/integrations/sarvam/speech.ts', '../supabase', 'adapters never call each other'],
    ['web/src/main.tsx', '../../api/src/access/can', 'the interface only talks over HTTP'],
    ['web/src/main.tsx', '@supabase/supabase-js', 'the interface never talks to a vendor'],
    ['web-grey/src/screens/ask.tsx', '../../../web/src/api/client', 'a design has only looks and words'],
    ['web-grey/src/screens/ask.tsx', '../../../web/src/screens/ask', 'one design never borrows from another'],
    ['web-lamp/src/screens/ask.tsx', '../../../web/src/api/client', 'a design has only looks and words'],
    ['web-lamp/src/screens/ask.tsx', '../../../web-grey/src/screens/ask', 'it shares words with grey, and no looks'],
  ])('%s may not import %s: %s', async (file, imported) => {
    expect(await allows(file, imported)).toBe(false)
  })
})
