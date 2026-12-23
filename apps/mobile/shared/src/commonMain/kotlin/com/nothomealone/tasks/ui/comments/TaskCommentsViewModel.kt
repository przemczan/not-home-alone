package com.nothomealone.tasks.ui.comments

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.members.MembersRepository
import com.nothomealone.tasks.data.TaskCommentsSource
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.data.TasksRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.stateIn

/**
 * A task's comments (design 9.6): the [TaskCommentsSource] the shared thread reads, with the member's
 * [TaskViewer] kept as it is now for who may delete.
 */
class TaskCommentsViewModel(
    taskId: String,
    repository: TasksRepository,
    membersRepository: MembersRepository,
    viewer: Flow<TaskViewer>,
) : ViewModel() {
    val source: TaskCommentsSource =
        TaskCommentsSource(
            taskId = taskId,
            repository = repository,
            members = membersRepository,
            viewer = viewer.stateIn(viewModelScope, SharingStarted.Eagerly, TaskViewer.None),
            task = repository.task(taskId),
        )
}
