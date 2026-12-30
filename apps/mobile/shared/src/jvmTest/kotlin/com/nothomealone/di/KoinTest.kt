package com.nothomealone.di

import androidx.datastore.core.DataStore
import androidx.lifecycle.SavedStateHandle
import com.nothomealone.appupdate.ReleaseSigningKey
import com.nothomealone.calendar.ui.event.EventFormRequest
import com.nothomealone.calendar.ui.outside.OpenedOutsideEvent
import com.nothomealone.comments.CommentsSource
import com.nothomealone.documents.data.FamilyDocument
import com.nothomealone.documents.ui.form.DocumentFormRequest
import com.nothomealone.location.setup.SetupPurpose
import com.nothomealone.location.turnon.TurnOnModels
import com.nothomealone.notes.NewNoteRoute
import com.nothomealone.notes.data.NotesPlace
import com.nothomealone.platform.AppInfo
import com.nothomealone.tasks.rewards.PointsHistoryRoute
import com.nothomealone.tasks.ui.form.TaskFormRequest
import io.ktor.client.HttpClientConfig
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.datetime.TimeZone
import kotlinx.io.files.Path
import org.koin.core.annotation.KoinExperimentalAPI
import org.koin.dsl.module
import org.koin.test.verify.verify
import kotlin.random.Random
import kotlin.test.Test

@OptIn(KoinExperimentalAPI::class)
class KoinTest {
    @Test
    fun everyDefinitionResolves() {
        // AppInfo comes from the app module's build (initKoin), SavedStateHandle from the ViewModel's owner,
        // DataStore is made inside its definition; the others are constructor defaults or lambdas.
        module { includes(platformModule, appModule) }.verify(
            extraTypes =
                listOf(
                    AppInfo::class,
                    SavedStateHandle::class,
                    DataStore::class,
                    HttpClientConfig::class,
                    Int::class,
                    Boolean::class,
                    // AuthRepository's cleaners and counters, read from the scope when the session ends.
                    Function0::class,
                    // LiveUpdatesClient's session, randomness and origin; its module entries are a Function0.
                    StateFlow::class,
                    Random::class,
                    Function1::class,
                    // MemberBar's saving of the picks, a suspending lambda with an argument.
                    Function2::class,
                    // Chat's TypingStore runs in the AppScope's scope; ConversationsViewModel is told whether
                    // the member may start conversations, and SendToViewModel whether they may send, from the
                    // modules' permissions.
                    CoroutineScope::class,
                    Flow::class,
                    // ConversationViewModel's conversation id, NoteViewModel's note id and MemberViewModel's
                    // member id, parameters from their routes.
                    String::class,
                    // NotesListViewModel's place, a parameter from its route.
                    NotesPlace::class,
                    // NewNoteViewModel's route, a parameter.
                    NewNoteRoute::class,
                    // The calendar's view models read the phone's zone, and the event form its request, a parameter.
                    TimeZone::class,
                    EventFormRequest::class,
                    // The outside event opened, a parameter.
                    OpenedOutsideEvent::class,
                    // The task form's request, and the comments thread's source, parameters.
                    TaskFormRequest::class,
                    CommentsSource::class,
                    // The document form's request and the document Renew is for, parameters.
                    DocumentFormRequest::class,
                    FamilyDocument::class,
                    // What the location set-up is for, a parameter from its route.
                    SetupPurpose::class,
                    // What turning location on reads about the member, made inside each definition that asks.
                    TurnOnModels::class,
                    // A points history's route, a parameter.
                    PointsHistoryRoute::class,
                    // App updates' cache folder, made inside its definition from the platform's cache, and the
                    // release signing keys the build pins.
                    Path::class,
                    List::class,
                    ReleaseSigningKey::class,
                ),
        )
    }
}
