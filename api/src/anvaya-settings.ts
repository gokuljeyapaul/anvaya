import { NEW_ACCOUNTS_DAILY_MAX, NEW_ACCOUNTS_NETWORK_MAX } from './access/new-accounts'
import { adminsIn } from './admins'
import { settingOr, webOriginIn, wholeNumber } from './choices'
import type { Settings } from './choices'
import { circleLimitsIn } from './circle-limits'
import { HELPER_DAILY_MAX } from './core/helper'
import { LINKS_DAILY_MAX } from './core/stories'
import { DAILY_SHARE_PAISE } from './jobs'
import { keepIn } from './keep'
import { letterTimesIn } from './letter-times'
import { linkSecretIn } from './link-secret'
import { mediaLimitsIn } from './media-limits'
import { safetyLimitsIn } from './safety-settings'
import { passkeySettingsIn } from './passkey-settings'
import { shareWaitIn } from './share-wait'

/** Everything about Anvaya itself that is a setting. A wrong one throws, so nothing starts with it. */
export function anvayaSettingsIn(settings: Settings) {
  return {
    ...circleLimitsIn(settings),
    ...mediaLimitsIn(settings),
    ...safetyLimitsIn(settings),
    ...letterTimesIn(settings),
    ...passkeySettingsIn(settings),
    ...shareWaitIn(settings),
    newAccountsDailyMax: wholeNumber(settings, 'NEW_ACCOUNTS_DAILY_MAX', NEW_ACCOUNTS_DAILY_MAX, 1),
    newAccountsNetworkMax: wholeNumber(settings, 'NEW_ACCOUNTS_NETWORK_MAX', NEW_ACCOUNTS_NETWORK_MAX, 1),
    admins: adminsIn(settings),
    ...(settings.VERSION && { version: settings.VERSION }),
    ...(settings.DEPLOYMENT && { deployment: settings.DEPLOYMENT }),
    keep: keepIn(settings),
    webOrigin: webOriginIn(settings),
    linkSecret: linkSecretIn(settings),
    dailyLimitPaise: Number(settingOr(settings, 'DAILY_LIMIT_INR', '75')) * 100,
    dailySharePaise: wholeNumber(settings, 'DAILY_SHARE_INR', DAILY_SHARE_PAISE / 100, 1) * 100,
    helperDailyMax: wholeNumber(settings, 'HELPER_DAILY_MAX', HELPER_DAILY_MAX, 1),
    linksDailyMax: wholeNumber(settings, 'LINKS_DAILY_MAX', LINKS_DAILY_MAX, 1),
  }
}
