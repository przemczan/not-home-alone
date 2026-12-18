package com.nothomealone.tasks.data

import com.nothomealone.auth.MemberRole
import com.nothomealone.modules.ModulePermission
import com.nothomealone.tasks.ME
import com.nothomealone.tasks.OTHER
import com.nothomealone.tasks.task
import com.nothomealone.tasks.taskViewer
import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** apps/web/src/surfaces/tasks/task-rules.test.ts. */
class TaskViewerTest {
    private val viewer = taskViewer()
    private val editor = taskViewer(permission = ModulePermission.Edit)
    private val parent = taskViewer(role = MemberRole.Parent)

    @Test
    fun markingDoneNeedsViewOnATaskGivenToMeOrToAnyoneAndEditOnAnothers() {
        assertTrue(viewer.mayMarkDone(task()))
        assertTrue(viewer.mayMarkDone(task(assigneeId = null)))
        assertFalse(viewer.mayMarkDone(task(assigneeId = OTHER)))
        assertTrue(editor.mayMarkDone(task(assigneeId = OTHER)))
    }

    @Test
    fun markingDoneIsOnlyForAnOpenTask() {
        assertFalse(editor.mayMarkDone(task(status = TaskStatus.Done)))
    }

    @Test
    fun undoingDoneIsForWhoeverMarkedADoneTaskWithoutPointsDoneOrAParent() {
        assertTrue(viewer.mayUndoDone(task(status = TaskStatus.Done, doneBy = ME)))
        assertFalse(viewer.mayUndoDone(task(status = TaskStatus.Done, doneBy = OTHER)))
        assertTrue(parent.mayUndoDone(task(status = TaskStatus.Done, doneBy = OTHER)))
    }

    @Test
    fun undoingDoneIsForWhoeverMarkedAWaitingTaskDoneOrAParent() {
        val waiting = task(status = TaskStatus.WaitingForApproval, doneBy = ME, points = 10)

        assertTrue(viewer.mayUndoDone(waiting))
        assertFalse(viewer.mayUndoDone(waiting.copy(doneBy = OTHER)))
        assertTrue(parent.mayUndoDone(waiting.copy(doneBy = OTHER)))
    }

    @Test
    fun undoingDoneIsForAParentAloneOnceTheTasksPointsWereAdded() {
        val approved = task(status = TaskStatus.Done, doneBy = ME, points = 10, pointsAdded = 10)

        assertFalse(viewer.mayUndoDone(approved))
        assertFalse(editor.mayUndoDone(approved))
        assertTrue(parent.mayUndoDone(approved))
    }

    @Test
    fun undoingDoneIsForWhoeverMarkedItDoneWhenItsPointsWerentAddedAsWhileRewardsWasOff() {
        val doneWhileOff = task(status = TaskStatus.Done, doneBy = ME, points = 10, pointsAdded = 0)

        assertTrue(viewer.mayUndoDone(doneWhileOff))
        assertFalse(viewer.mayUndoDone(doneWhileOff.copy(doneBy = OTHER)))
    }

    @Test
    fun undoingDoneIsNeverForAnOpenTask() {
        assertFalse(parent.mayUndoDone(task()))
        assertFalse(viewer.mayUndoDone(task(doneBy = ME)))
    }

    @Test
    fun tickingStepsNeedsViewOnATaskGivenToMeAndEditOnAnyOtherAnyonesIncluded() {
        assertTrue(viewer.mayTickSteps(task()))
        assertFalse(viewer.mayTickSteps(task(assigneeId = null)))
        assertFalse(viewer.mayTickSteps(task(assigneeId = OTHER)))
        assertTrue(editor.mayTickSteps(task(assigneeId = OTHER)))
    }

    @Test
    fun editingNeedsEditAlone() {
        assertFalse(viewer.mayEdit)
        assertTrue(editor.mayEdit)
    }

    @Test
    fun sharingIsForTheOwnersOwnPrivateTaskWithEdit() {
        val mine = task(private = true, ownerId = ME)

        assertTrue(editor.mayShare(mine))
        assertFalse(viewer.mayShare(mine))
        assertFalse(editor.mayShare(task(ownerId = ME)))
        assertFalse(editor.mayShare(task(private = true)))
    }

    @Test
    fun deletingNeedsEditAsTheOwnerAParentOrAnAdmin() {
        assertTrue(editor.mayDelete(task(ownerId = ME)))
        assertFalse(editor.mayDelete(task()))
        assertTrue(taskViewer(permission = ModulePermission.Edit, role = MemberRole.Parent).mayDelete(task()))
        assertTrue(taskViewer(permission = ModulePermission.Edit, isAdmin = true).mayDelete(task()))
        assertFalse(parent.mayDelete(task(ownerId = ME)))
    }

    @Test
    fun deletingACommentIsForItsAuthorAParentOrAnAdmin() {
        assertTrue(viewer.mayDeleteComment(ME))
        assertFalse(viewer.mayDeleteComment(OTHER))
        assertTrue(parent.mayDeleteComment(OTHER))
        assertTrue(taskViewer(isAdmin = true).mayDeleteComment(OTHER))
    }

    @Test
    fun onlyAParentApprovesAndOnlyATaskWaitingForApprovalWhateverRewards() {
        val waiting = task(status = TaskStatus.WaitingForApproval, doneBy = OTHER, points = 10)

        assertTrue(parent.mayApprove(waiting))
        assertTrue(taskViewer(role = MemberRole.Parent, rewardsOn = true).mayApprove(waiting))
        assertFalse(viewer.mayApprove(waiting))
        assertFalse(editor.mayApprove(waiting))
        assertFalse(parent.mayApprove(task()))
        assertFalse(parent.mayApprove(task(status = TaskStatus.Done)))
    }

    @Test
    fun aParentSetsPointsWhileRewardsIsOnNeverOnAPrivateOrDoneTask() {
        val rewardsParent = taskViewer(role = MemberRole.Parent, permission = ModulePermission.Edit, rewardsOn = true)

        assertTrue(rewardsParent.maySetPoints(private = false, status = null))
        assertTrue(rewardsParent.maySetPoints(private = false, status = TaskStatus.Open))
        assertTrue(rewardsParent.maySetPoints(private = false, status = TaskStatus.WaitingForApproval))
        assertFalse(rewardsParent.maySetPoints(private = false, status = TaskStatus.Done))
        assertFalse(rewardsParent.maySetPoints(private = true, status = null))
        assertFalse(rewardsParent.copy(rewardsOn = false).maySetPoints(private = false, status = null))
        assertFalse(taskViewer(permission = ModulePermission.Edit, rewardsOn = true).maySetPoints(private = false, status = null))
    }

    @Test
    fun pointsShowOnlyWhileRewardsIsOn() {
        assertFalse(parent.showsPoints)
        assertTrue(taskViewer(rewardsOn = true).showsPoints)
    }

    @Test
    fun undoingAnApprovedTaskIsAParentsAloneWhetherRewardsIsOnOrOff() {
        val approved = task(status = TaskStatus.Done, doneBy = ME, points = 10, pointsAdded = 10)

        assertFalse(taskViewer(rewardsOn = true).mayUndoDone(approved))
        assertFalse(taskViewer(rewardsOn = false).mayUndoDone(approved))
        assertTrue(taskViewer(role = MemberRole.Parent, rewardsOn = false).mayUndoDone(approved))
        assertTrue(taskViewer(role = MemberRole.Parent, rewardsOn = true).mayUndoDone(approved))
    }

    @Test
    fun onlyAParentFiltersTheTasksWaitingForApproval() {
        assertTrue(parent.mayFilterWaiting)
        assertFalse(viewer.mayFilterWaiting)
        assertFalse(editor.mayFilterWaiting)
    }

    @Test
    fun nobodySignedInMayDoAnything() {
        val none = TaskViewer.None

        assertFalse(none.mayMarkDone(task(assigneeId = null)))
        assertFalse(none.mayTickSteps(task()))
        assertFalse(none.mayDeleteComment(ME))
    }
}
