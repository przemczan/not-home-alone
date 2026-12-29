package com.nothomealone.location.reminders

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.location.LocationSetupRoute
import com.nothomealone.location.data.RemindersRepository
import com.nothomealone.location.phone.SendingWithoutSharing
import com.nothomealone.modules.ItemActionSheetHost
import com.nothomealone.modules.ItemActionSlot
import com.nothomealone.modules.ModulePermission
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_bell_plus
import com.nothomealone.resources.location_reminders_added
import com.nothomealone.resources.location_reminders_item_action
import com.nothomealone.time.nowEachMinute
import com.nothomealone.ui.components.PanelOverScreen
import kotlinx.coroutines.flow.Flow
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString
import kotlin.time.Clock

/**
 * Location's item action (docs/mobile-app/decisions/0025): "Remind me at a place" on another module's item, a new
 * reminder with the item's title and its link. Only its owner sees a reminder, so it takes private items too.
 */
class RemindAtPlaceAction(
    private val repository: RemindersRepository,
    private val family: Flow<ReminderFamily>,
    private val sending: SendingWithoutSharing,
    private val clock: Clock,
) : ItemActionSlot {
    override val label: StringResource = Res.string.location_reminders_item_action

    override val icon = Res.drawable.ic_bell_plus

    override val needs: ModulePermission = ModulePermission.View

    override val takesPrivateItems: Boolean = true

    @Composable
    override fun Sheet(host: ItemActionSheetHost) {
        val scope = rememberCoroutineScope()
        val form = remember(host.item.link) { ReminderForm(item = host.item) }
        val model = remember(form) { ReminderFormModel(repository, sending, scope).apply { open(form) } }
        val family by family.collectAsStateWithLifecycle(ReminderFamily())
        val now by remember { nowEachMinute(clock) }.collectAsStateWithLifecycle(clock.now())
        var offersOwnLocation by remember { mutableStateOf(false) }
        LaunchedEffect(model) {
            model.saved.collect { saved ->
                offersOwnLocation = saved.offersOwnLocation
                if (!saved.offersOwnLocation) host.showSnackbar(getString(Res.string.location_reminders_added), null) {}
            }
        }
        PanelOverScreen(
            // The form's own, not the model's: it still shows while the panel sinks.
            panel = reminderFormPanel(form, family, now, onSave = { model.onSave(family) }, onClose = model::close),
            open = model.form != null,
            onGone = {
                host.onClose()
                if (offersOwnLocation) host.navigator.push(LocationSetupRoute(ownReminders = true, offer = true))
            },
        )
    }
}
