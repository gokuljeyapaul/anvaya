import { expect, it } from 'vitest'
import { anvayaSettingsIn } from '../../api/src/anvaya-settings'

const HOME = 'https://anvaya.example.org'
const read = (settings: Record<string, string>) => anvayaSettingsIn({ WEB_ORIGIN: HOME, ...settings })
const APP = `android:apk-key-hash:${'a'.repeat(43)}`

it('passkeys belong to our own address unless a setting says otherwise', () => {
  expect(read({})).toMatchObject({ passkeySiteId: 'anvaya.example.org', passkeyOrigins: [HOME] })
  expect(anvayaSettingsIn({})).toMatchObject({
    passkeySiteId: 'localhost',
    passkeyOrigins: ['http://localhost:5173'],
  })
})

it('a phone app can be let in later, without a change to the code', () => {
  const settings = { PASSKEY_SITE_ID: 'example.org', PASSKEY_ORIGINS: `${HOME}, https://m.example.org, ${APP}` }
  expect(read(settings)).toMatchObject({
    passkeySiteId: 'example.org',
    passkeyOrigins: [HOME, 'https://m.example.org', APP],
  })
})

it.each([
  ['PASSKEY_SITE_ID', 'https://anvaya.example.org'],
  ['PASSKEY_SITE_ID', 'elsewhere.org'],
  // Not a parent of our address, though it ends the same.
  ['PASSKEY_SITE_ID', 'ya.example.org'],
  // Every website in the world with this ending would share our passkeys.
  ['PASSKEY_SITE_ID', 'org'],
  ['PASSKEY_ORIGINS', '*'],
  ['PASSKEY_ORIGINS', 'https://*.example.org'],
  ['PASSKEY_ORIGINS', `${HOME}/`],
  ['PASSKEY_ORIGINS', `${HOME}/anvaya`],
  ['PASSKEY_ORIGINS', 'http://anvaya.example.org'],
  ['PASSKEY_ORIGINS', 'https://evil.test'],
  // Our own website must still work.
  ['PASSKEY_ORIGINS', APP],
  ['PASSKEY_ORIGINS', `${HOME},android:apk-key-hash:short`],
])('a wrong %s stops the app from starting: %s', (setting, wrong) => {
  expect(() => read({ [setting]: wrong })).toThrow(setting)
})
