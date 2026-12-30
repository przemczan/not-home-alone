package com.nothomealone.location.reminders

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.LocationSetupRoute
import com.nothomealone.location.data.RemindersRepository
import com.nothomealone.location.phone.SendingWithoutSharing
import com.nothomealone.location.setup.PhoneSetup
import com.nothomealone.location.turnon.TurnOnActions
import com.nothomealone.location.turnon.TurnOnFor
import com.nothomealone.location.turnon.TurnOnPanelUiState
import com.nothomealone.location.turnon.TurnOnViewModel
import com.nothomealone.location.turnon.turnOnPanel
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
import org.koin.compose.viewmodel.koinViewModel
import kotlin.time.Clock

/**
 * Location's item action (docs/mobile-app/decisions/0025): "Remind me at a place" on another module's item, a new
 * reminder with the item's title and its link. Only its owner sees a reminder, so it takes private items too.
 */
class RemindAtPlaceAction(
    private val repository: RemindersRepository,
    private val family: Flow<ReminderFamily>,
    private val sending: SendingWithoutSharing,
    private val phone: PhoneSetup,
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
        val model = remember(form) { ReminderFormModel(repository, sending, phone, scope).apply { open(form) } }
        val family by family.collectAsStateWithLifecycle(ReminderFamily())
        val reminders by repository.reminders.collectAsStateWithLifecycle(LoadState.Loading)
        val now by remember { nowEachMinute(clock) }.collectAsStateWithLifecycle(clock.now())
        var next: ReminderNext? by remember { mutableStateOf(null) }
        var askedFor: TurnOnFor? by remember { mutableStateOf(null) }
        LaunchedEffect(model) {
            model.saved.collect { saved ->
                next = saved.next
                if (saved.next == null) host.showSnackbar(getString(Res.string.location_reminders_added), null) {}
            }
        }
        // Once the form is gone, as two panels never move at once.
        askedFor?.let {
            TurnOnOverScreen(it, host)
            return
        }
        PanelOverScreen(
            // The form's own, not the model's: it still shows while the panel sinks.
            panel =
                reminderFormPanel(
                    form = form,
                    family = family,
                    now = now,
                    onSave = { model.onSave(family) },
                    onClose = model::close,
                    location = remindersLocationOf(family, (reminders as? LoadState.Content)?.data),
                    onTurnOnNow = { model.onSave(family, turnOnNow = true) },
                ),
            open = model.form != null,
            onGone = {
                when (val then = next) {
                    null -> {
                        host.onClose()
                    }

                    ReminderNext.OfferOwnLocation -> {
                        host.closeAndPush(LocationSetupRoute(ownReminders = true, offer = true))
                    }

                    ReminderNext.AllowLocation -> {
                        host.closeAndPush(LocationSetupRoute(everyUse = true))
                    }

                    is ReminderNext.TurnOn -> {
                        askedFor = then.turnOnFor
                    }
                }
            },
        )
    }
}

/** Asks to turn location on over the item's screen, or in the step that comes with the disclosure. */
@Composable
private fun TurnOnOverScreen(
    turnOnFor: TurnOnFor,
    host: ItemActionSheetHost,
    viewModel: TurnOnViewModel = koinViewModel(key = "location-turn-on"),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    // It still shows while the panel sinks.
    var lastShown: TurnOnPanelUiState? by remember { mutableStateOf(null) }
    LaunchedEffect(uiState) { uiState?.let { lastShown = it } }
    LaunchedEffect(viewModel) {
        viewModel.ask(turnOnFor)
        viewModel.toPush.collect { route -> host.closeAndPush(route) }
    }
    (uiState ?: lastShown)?.let { shown ->
        PanelOverScreen(panel = turnOnPanel(shown, TurnOnActions(viewModel)), open = uiState != null, onGone = host.onClose)
    }
}

private fun ItemActionSheetHost.closeAndPush(route: Any) {
    onClose()
    navigator.push(route)
}
