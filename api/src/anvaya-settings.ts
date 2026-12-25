import { settingOr, webOriginIn } from './choices'
import type { Settings } from './choices'
import { circleLimitsIn } from './circle-limits'
import { keepIn } from './keep'
import { letterTimesIn } from './letter-times'
import { linkSecretIn } from './link-secret'
import { mediaLimitsIn } from './media-limits'
import { passkeySettingsIn } from './passkey-settings'

/** Everything about Anvaya itself that is a setting. A wrong one throws, so nothing starts with it. */
export function anvayaSettingsIn(settings: Settings) {
  return {
    ...circleLimitsIn(settings),
    ...mediaLimitsIn(settings),
    ...letterTimesIn(settings),
    ...passkeySettingsIn(settings),
    keep: keepIn(settings),
    webOrigin: webOriginIn(settings),
    linkSecret: linkSecretIn(settings),
    dailyLimitPaise: Number(settingOr(settings, 'DAILY_LIMIT_INR', '75')) * 100,
  }
}
