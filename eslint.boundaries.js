/**
 * @param {string[]} files
 * @param {string[][]} patterns
 * @returns {import('eslint').Linter.Config}
 */
const rule = (files, ...patterns) => ({
  files,
  rules: {
    'no-restricted-imports': ['error', { patterns: patterns.map(([regex, message]) => ({ regex, message })) }],
  },
})

/** @param {string[]} names */
const onlyPackages = (...names) => [
  `^(?!\\.|(?:${names.join('|')})$)`,
  names.length > 0 ? `Only these packages belong here: ${names.join(', ')}.` : 'No packages belong here.',
]
const noVendors = ['integrations/(?!ports$)', 'Depend on integrations/ports, never on a vendor.']
const noHttp = ['(?:^|/)http(?:/|$)', 'Only http/ knows about requests and responses.']

/** Which folder may import what. Tested in tests/unit/boundaries.test.ts. */
export const boundaries = [
  rule(['shared/src/**/*.ts'], onlyPackages('zod'), ['(?:api|web)/', 'Agreements depend on nothing else.']),
  rule(['api/src/{access,core,events,identity,jobs}/**/*.ts'], onlyPackages('@anvaya/shared'), noVendors, noHttp, [
    '(?:^|/)(?:circles|stories|words|consent|messages|trash|theatre|media|posts|timelines|housekeeping|letters|cities|passkeys|children|voices|readings|tales|helper|sharing|links|changes|admins)/',
    'Use another module through its index.',
  ]),
  rule(
    ['api/src/integrations/**/*.ts'],
    [
      '(?:^|/)(?:access|core|identity|jobs|http|supabase|sarvam|email|fake)(?:/|$)',
      'Adapters depend only on ports, never on the core or on each other.',
    ],
  ),
  rule(['web/src/**/*.{ts,tsx}'], onlyPackages('@anvaya/shared', 'react', 'react-dom/client'), [
    '(?:\\.\\./)+(?:api/src|shared)/',
    'The interface talks to the backend over HTTP, through web/src/api/client.',
  ]),
  rule(['web-grey/src/**/*.{ts,tsx}'], onlyPackages('@anvaya/shared', 'react', 'react-dom/client'), [
    '(?:\\.\\./)+(?:api/|shared/|web/src/(?!flows(?:/say|/same-words)?$))',
    'A design has only looks and words. What it does comes from web/src/flows.',
  ]),
  rule(['web-lamp/src/**/*.{ts,tsx}'], onlyPackages('@anvaya/shared', 'react', 'react-dom/client'), [
    '(?:\\.\\./)+(?:api/|shared/|web/src/(?!flows(?:/say)?$)|web-grey/src/(?!(?:copy/en|copy/about|dates|languages|ring|router)$))',
    'A design has only looks. What it does comes from web/src/flows, and the words it shares are those of web-grey.',
  ]),
]
