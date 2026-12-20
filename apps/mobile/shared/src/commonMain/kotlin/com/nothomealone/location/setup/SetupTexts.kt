package com.nothomealone.location.setup

import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_battery_warning
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_map_pin_off
import com.nothomealone.resources.ic_radar
import com.nothomealone.resources.ic_zap_off
import com.nothomealone.resources.location_phone_may_stop_background_banner
import com.nothomealone.resources.location_phone_may_stop_background_hint
import com.nothomealone.resources.location_phone_may_stop_background_title
import com.nothomealone.resources.location_phone_may_stop_battery_optimisation_banner
import com.nothomealone.resources.location_phone_may_stop_battery_optimisation_hint
import com.nothomealone.resources.location_phone_may_stop_battery_optimisation_title
import com.nothomealone.resources.location_phone_may_stop_battery_saver_banner
import com.nothomealone.resources.location_phone_may_stop_battery_saver_hint
import com.nothomealone.resources.location_phone_may_stop_battery_saver_title
import com.nothomealone.resources.location_phone_may_stop_location_off_banner
import com.nothomealone.resources.location_phone_may_stop_location_off_hint
import com.nothomealone.resources.location_phone_may_stop_location_off_title
import com.nothomealone.resources.location_phone_may_stop_location_permission_banner
import com.nothomealone.resources.location_phone_may_stop_location_permission_hint
import com.nothomealone.resources.location_phone_may_stop_location_permission_title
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

/** A line of a checklist: its [title] and the [hint] under it, which says what to do. */
internal class LineTexts(
    val title: StringResource,
    val hint: StringResource,
)

/** What the maker's checklist says of each setting (design 6.4). */
internal val makerSettingTexts: Map<MakerSetting, LineTexts> =
    mapOf(
        MakerSetting.Autostart to
            LineTexts(Res.string.location_phone_setup_maker_autostart_title, Res.string.location_phone_setup_maker_autostart_hint),
        MakerSetting.XiaomiBatterySaver to
            LineTexts(
                Res.string.location_phone_setup_maker_xiaomi_battery_saver_title,
                Res.string.location_phone_setup_maker_xiaomi_battery_saver_hint,
            ),
        MakerSetting.HuaweiAppLaunch to
            LineTexts(
                Res.string.location_phone_setup_maker_huawei_app_launch_title,
                Res.string.location_phone_setup_maker_huawei_app_launch_hint,
            ),
        MakerSetting.SamsungNeverSleepingApps to
            LineTexts(
                Res.string.location_phone_setup_maker_samsung_never_sleeping_title,
                Res.string.location_phone_setup_maker_samsung_never_sleeping_hint,
            ),
        MakerSetting.SamsungAppBattery to
            LineTexts(
                Res.string.location_phone_setup_maker_samsung_app_battery_title,
                Res.string.location_phone_setup_maker_samsung_app_battery_hint,
            ),
        MakerSetting.ColorOsBackgroundActivity to
            LineTexts(
                Res.string.location_phone_setup_maker_coloros_background_title,
                Res.string.location_phone_setup_maker_coloros_background_hint,
            ),
        MakerSetting.VivoHighBackgroundPower to
            LineTexts(
                Res.string.location_phone_setup_maker_vivo_background_power_title,
                Res.string.location_phone_setup_maker_vivo_background_power_hint,
            ),
        MakerSetting.LockInRecentApps to
            LineTexts(
                Res.string.location_phone_setup_maker_lock_in_recents_title,
                Res.string.location_phone_setup_maker_lock_in_recents_hint,
            ),
    )

/** What "Sharing may stop" says of a missing setting: its row's icon, title and hint, and the banner's sentence. */
internal class MissingTexts(
    val icon: DrawableResource,
    val title: StringResource,
    val hint: StringResource,
    val banner: StringResource,
)

/** Design 6.5's rows; the background row's hint names Android's option. */
internal val missingSettingTexts: Map<MissingSetting, MissingTexts> =
    mapOf(
        MissingSetting.LocationPermission to
            MissingTexts(
                Res.drawable.ic_map_pin,
                Res.string.location_phone_may_stop_location_permission_title,
                Res.string.location_phone_may_stop_location_permission_hint,
                Res.string.location_phone_may_stop_location_permission_banner,
            ),
        MissingSetting.LocationOff to
            MissingTexts(
                Res.drawable.ic_map_pin_off,
                Res.string.location_phone_may_stop_location_off_title,
                Res.string.location_phone_may_stop_location_off_hint,
                Res.string.location_phone_may_stop_location_off_banner,
            ),
        MissingSetting.Background to
            MissingTexts(
                Res.drawable.ic_radar,
                Res.string.location_phone_may_stop_background_title,
                Res.string.location_phone_may_stop_background_hint,
                Res.string.location_phone_may_stop_background_banner,
            ),
        MissingSetting.BatteryOptimisation to
            MissingTexts(
                Res.drawable.ic_battery_warning,
                Res.string.location_phone_may_stop_battery_optimisation_title,
                Res.string.location_phone_may_stop_battery_optimisation_hint,
                Res.string.location_phone_may_stop_battery_optimisation_banner,
            ),
        MissingSetting.BatterySaver to
            MissingTexts(
                Res.drawable.ic_zap_off,
                Res.string.location_phone_may_stop_battery_saver_title,
                Res.string.location_phone_may_stop_battery_saver_hint,
                Res.string.location_phone_may_stop_battery_saver_banner,
            ),
    )
