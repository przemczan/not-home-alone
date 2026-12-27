package com.nothomealone.location.setup

import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_battery_medium
import com.nothomealone.resources.ic_battery_warning
import com.nothomealone.resources.ic_crosshair
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_map_pin_off
import com.nothomealone.resources.ic_power
import com.nothomealone.resources.ic_radar
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.ic_zap_off
import com.nothomealone.resources.location_phone_may_stop_background_hint
import com.nothomealone.resources.location_phone_may_stop_background_refresh_hint
import com.nothomealone.resources.location_phone_may_stop_background_refresh_title
import com.nothomealone.resources.location_phone_may_stop_background_title
import com.nothomealone.resources.location_phone_may_stop_battery_optimisation_hint
import com.nothomealone.resources.location_phone_may_stop_battery_optimisation_title
import com.nothomealone.resources.location_phone_may_stop_battery_saver_hint
import com.nothomealone.resources.location_phone_may_stop_battery_saver_title
import com.nothomealone.resources.location_phone_may_stop_location_off_title
import com.nothomealone.resources.location_phone_may_stop_location_permission_hint
import com.nothomealone.resources.location_phone_may_stop_location_permission_title
import com.nothomealone.resources.location_phone_may_stop_precise_location_hint
import com.nothomealone.resources.location_phone_may_stop_precise_location_title
import com.nothomealone.resources.location_phone_setup_maker_autostart_hint
import com.nothomealone.resources.location_phone_setup_maker_autostart_title
import com.nothomealone.resources.location_phone_setup_maker_coloros_background_hint
import com.nothomealone.resources.location_phone_setup_maker_coloros_background_title
import com.nothomealone.resources.location_phone_setup_maker_huawei_app_launch_hint
import com.nothomealone.resources.location_phone_setup_maker_huawei_app_launch_title
import com.nothomealone.resources.location_phone_setup_maker_lock_in_recents_hint
import com.nothomealone.resources.location_phone_setup_maker_lock_in_recents_title
import com.nothomealone.resources.location_phone_setup_maker_samsung_app_battery_hint
import com.nothomealone.resources.location_phone_setup_maker_samsung_app_battery_title
import com.nothomealone.resources.location_phone_setup_maker_samsung_never_sleeping_hint
import com.nothomealone.resources.location_phone_setup_maker_samsung_never_sleeping_title
import com.nothomealone.resources.location_phone_setup_maker_vivo_background_power_hint
import com.nothomealone.resources.location_phone_setup_maker_vivo_background_power_title
import com.nothomealone.resources.location_phone_setup_maker_xiaomi_battery_saver_hint
import com.nothomealone.resources.location_phone_setup_maker_xiaomi_battery_saver_title
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource

/** A row of a maker's step: its icon, its [title] and the [hint] under it, which says what to do. */
internal class MakerTexts(
    val icon: DrawableResource,
    val title: StringResource,
    val hint: StringResource,
)

/** What the maker's checklist says of each setting. */
internal val makerSettingTexts: Map<MakerSetting, MakerTexts> =
    mapOf(
        MakerSetting.Autostart to
            MakerTexts(
                Res.drawable.ic_power,
                Res.string.location_phone_setup_maker_autostart_title,
                Res.string.location_phone_setup_maker_autostart_hint,
            ),
        MakerSetting.XiaomiBatterySaver to
            MakerTexts(
                Res.drawable.ic_battery_medium,
                Res.string.location_phone_setup_maker_xiaomi_battery_saver_title,
                Res.string.location_phone_setup_maker_xiaomi_battery_saver_hint,
            ),
        MakerSetting.HuaweiAppLaunch to
            MakerTexts(
                Res.drawable.ic_power,
                Res.string.location_phone_setup_maker_huawei_app_launch_title,
                Res.string.location_phone_setup_maker_huawei_app_launch_hint,
            ),
        MakerSetting.SamsungNeverSleepingApps to
            MakerTexts(
                Res.drawable.ic_battery_medium,
                Res.string.location_phone_setup_maker_samsung_never_sleeping_title,
                Res.string.location_phone_setup_maker_samsung_never_sleeping_hint,
            ),
        MakerSetting.SamsungAppBattery to
            MakerTexts(
                Res.drawable.ic_battery_medium,
                Res.string.location_phone_setup_maker_samsung_app_battery_title,
                Res.string.location_phone_setup_maker_samsung_app_battery_hint,
            ),
        MakerSetting.ColorOsBackgroundActivity to
            MakerTexts(
                Res.drawable.ic_battery_medium,
                Res.string.location_phone_setup_maker_coloros_background_title,
                Res.string.location_phone_setup_maker_coloros_background_hint,
            ),
        MakerSetting.VivoHighBackgroundPower to
            MakerTexts(
                Res.drawable.ic_battery_medium,
                Res.string.location_phone_setup_maker_vivo_background_power_title,
                Res.string.location_phone_setup_maker_vivo_background_power_hint,
            ),
        MakerSetting.LockInRecentApps to
            MakerTexts(
                Res.drawable.ic_lock,
                Res.string.location_phone_setup_maker_lock_in_recents_title,
                Res.string.location_phone_setup_maker_lock_in_recents_hint,
            ),
    )

/** What "Sharing may stop" says of a missing setting: its row's icon, title and hint. */
internal class MissingTexts(
    val icon: DrawableResource,
    val title: StringResource,
    val hint: StringResource,
)

/** The panel's rows in the platform's [words]; the background row's hint names the option to choose. */
internal fun missingSettingTexts(words: SetupWords): Map<MissingSetting, MissingTexts> =
    mapOf(
        MissingSetting.LocationPermission to
            MissingTexts(
                Res.drawable.ic_map_pin,
                Res.string.location_phone_may_stop_location_permission_title,
                Res.string.location_phone_may_stop_location_permission_hint,
            ),
        MissingSetting.LocationOff to
            MissingTexts(
                Res.drawable.ic_map_pin_off,
                Res.string.location_phone_may_stop_location_off_title,
                words.locationOffHint,
            ),
        MissingSetting.Background to
            MissingTexts(
                Res.drawable.ic_radar,
                Res.string.location_phone_may_stop_background_title,
                Res.string.location_phone_may_stop_background_hint,
            ),
        MissingSetting.BackgroundRefresh to
            MissingTexts(
                Res.drawable.ic_refresh_cw,
                Res.string.location_phone_may_stop_background_refresh_title,
                Res.string.location_phone_may_stop_background_refresh_hint,
            ),
        MissingSetting.PreciseLocation to
            MissingTexts(
                Res.drawable.ic_crosshair,
                Res.string.location_phone_may_stop_precise_location_title,
                Res.string.location_phone_may_stop_precise_location_hint,
            ),
        MissingSetting.BatteryOptimisation to
            MissingTexts(
                Res.drawable.ic_battery_warning,
                Res.string.location_phone_may_stop_battery_optimisation_title,
                Res.string.location_phone_may_stop_battery_optimisation_hint,
            ),
        MissingSetting.BatterySaver to
            MissingTexts(
                Res.drawable.ic_zap_off,
                Res.string.location_phone_may_stop_battery_saver_title,
                Res.string.location_phone_may_stop_battery_saver_hint,
            ),
    )
