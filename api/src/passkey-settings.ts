import { settingOr, webOriginIn, WrongSetting } from './choices'
import type { Settings } from './choices'
import type { PasskeySite } from './integrations/passkeys'

/** What Android says instead of an address, when an app of ours asks. */
const ANDROID_APP = /^android:apk-key-hash:[\w-]{43}$/

/** Passkeys belong to our own website, and nowhere else may use them. */
export function passkeySiteOf({ webOrigin, passkeySiteId, passkeyOrigins }: Chosen): PasskeySite {
  const host = URL.canParse(webOrigin) ? new URL(webOrigin).hostname : webOrigin
  return { siteId: passkeySiteId ?? host, origins: passkeyOrigins ?? [webOrigin] }
}
interface Chosen {
  webOrigin: string
  passkeySiteId?: string
  passkeyOrigins?: string[]
}

/** They stop working when the site changes, so that is a setting: a phone app may need a wider one than our address. */
export function passkeySettingsIn(settings: Settings) {
  const home = webOriginIn(settings)
  const ours = passkeySiteOf({ webOrigin: home })
  const siteId = settingOr(settings, 'PASSKEY_SITE_ID', ours.siteId)
  if (!isWithin(ours.siteId, siteId) || (siteId !== ours.siteId && !siteId.includes('.'))) {
    throw new WrongSetting('PASSKEY_SITE_ID', siteId, 'must be the host of WEB_ORIGIN, or a domain that it is part of.')
  }

  const origins = settingOr(settings, 'PASSKEY_ORIGINS', home)
    .split(',')
    .map((one) => one.trim())
  const wrong = origins.find((one) => one !== home && !ANDROID_APP.test(one) && !isPageOn(siteId, home, one))
  if (wrong !== undefined) {
    throw new WrongSetting(
      'PASSKEY_ORIGINS',
      wrong,
      `must be a website on ${siteId} without a path, or an Android app.`,
    )
  }
  if (!origins.includes(home)) {
    throw new WrongSetting('PASSKEY_ORIGINS', origins.join(', '), 'must have WEB_ORIGIN among them.')
  }
  return { passkeySiteId: siteId, passkeyOrigins: origins }
}

const isWithin = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`)

/** Written exactly as a browser writes it, because it is compared letter by letter. */
function isPageOn(siteId: string, home: string, address: string): boolean {
  if (address.includes('*') || !URL.canParse(address)) return false
  const { origin, protocol, hostname } = new URL(address)
  const isSafe = protocol === 'https:' || (protocol === 'http:' && home.startsWith('http:'))
  return origin === address && isSafe && isWithin(hostname, siteId)
}
