package com.nothomealone.tasks.ui.comments

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.nothomealone.comments.CommentsScreen
import com.nothomealone.comments.CommentsViewModel
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.MembersRepository
import com.nothomealone.tasks.data.TaskCommentsSource
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.data.TasksRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * A task's comments (design 9.6): the [TaskCommentsSource] the shared thread reads, with the member's
 * [TaskViewer] kept as it is now for who may delete, and the task's title for the top bar.
 */
class TaskCommentsViewModel(
    taskId: String,
    repository: TasksRepository,
    membersRepository: MembersRepository,
    viewer: Flow<TaskViewer>,
) : ViewModel() {
    private val task = repository.task(taskId)

    val source: TaskCommentsSource =
        TaskCommentsSource(
            taskId = taskId,
            repository = repository,
            members = membersRepository,
            viewer = viewer.stateIn(viewModelScope, SharingStarted.Eagerly, TaskViewer.None),
            task = task,
        )

    /** The task's title; empty until it loads. */
    val title: StateFlow<String> =
        task
            .map { (it as? LoadState.Content)?.data?.title.orEmpty() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), "")

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/** A task's comments, pushed over its sheet (design 9.6): "Comments" over the task's title, and the thread. */
@Composable
fun TaskCommentsScreen(
    taskId: String,
    onBack: () -> Unit,
    viewModel: TaskCommentsViewModel = koinViewModel(key = "task-comments-source-$taskId") { parametersOf(taskId) },
) {
    val title by viewModel.title.collectAsStateWithLifecycle()
    val comments: CommentsViewModel = koinViewModel(key = "task-comments-$taskId") { parametersOf(viewModel.source) }
    CommentsScreen(title = title, viewModel = comments, onBack = onBack)
}
