package com.nothomealone.platform

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import kotlinx.cinterop.ExperimentalForeignApi
import kotlinx.cinterop.readValue
import kotlinx.cinterop.useContents
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime
import kotlinx.datetime.TimeZone
import kotlinx.datetime.atTime
import kotlinx.datetime.toInstant
import kotlinx.datetime.toKotlinInstant
import kotlinx.datetime.toLocalDateTime
import kotlinx.datetime.toNSDate
import platform.Foundation.NSDate
import platform.Foundation.NSTimeZone
import platform.Foundation.timeZoneForSecondsFromGMT
import platform.UIKit.NSLayoutConstraint
import platform.UIKit.UIAction
import platform.UIKit.UIAdaptivePresentationControllerDelegateProtocol
import platform.UIKit.UIBarButtonItem
import platform.UIKit.UIBarButtonSystemItem
import platform.UIKit.UIColor
import platform.UIKit.UIDatePicker
import platform.UIKit.UIDatePickerMode
import platform.UIKit.UIDatePickerStyle
import platform.UIKit.UILayoutFittingCompressedSize
import platform.UIKit.UINavigationController
import platform.UIKit.UIPresentationController
import platform.UIKit.UISheetPresentationControllerDetent
import platform.UIKit.UIViewController
import platform.UIKit.navigationItem
import platform.UIKit.presentationController
import platform.UIKit.sheetPresentationController
import platform.UIKit.systemBackgroundColor
import platform.UIKit.systemLayoutSizeFittingSize
import platform.UIKit.translatesAutoresizingMaskIntoConstraints
import platform.darwin.NSObject

/** iOS's time wheels in a sheet, with its own Cancel and Done; a swipe down backs out too. */
@Composable
actual fun rememberTimePicker(): TimePicker {
    val scope = rememberCoroutineScope()
    return remember(scope) { IosTimePicker(scope) }
}

private class IosTimePicker(
    private val scope: CoroutineScope,
) : TimePicker {
    override fun pickTime(
        initial: LocalTime,
        onPicked: (LocalTime) -> Unit,
    ) {
        scope.launch {
            pickOnWheels {
                // Without a time zone's clock changes, which skip an hour of one day.
                timeZone = NSTimeZone.timeZoneForSecondsFromGMT(0)
                date = ANY_DAY.atTime(initial).toInstant(TimeZone.UTC).toNSDate()
            }?.let {
                val time = it.toKotlinInstant().toLocalDateTime(TimeZone.UTC).time
                onPicked(LocalTime(time.hour, time.minute))
            }
        }
    }

    private companion object {
        val ANY_DAY = LocalDate(year = 2001, month = 1, day = 1)
    }
}

/** What the member set on the wheels [setUp] makes ready; null when they backed out. */
private suspend fun pickOnWheels(setUp: UIDatePicker.() -> Unit): NSDate? =
    answerOfSheet(notShown = null) { answer ->
        val picker =
            UIDatePicker().apply {
                datePickerMode = UIDatePickerMode.UIDatePickerModeTime
                preferredDatePickerStyle = UIDatePickerStyle.UIDatePickerStyleWheels
                setUp()
            }
        val page = pageWith(picker)
        val sheet = UINavigationController(rootViewController = page)

        fun closeWith(date: NSDate?) {
            closeSheet(sheet)
            answer(date)
        }
        page.navigationItem.leftBarButtonItem =
            systemButton(UIBarButtonSystemItem.UIBarButtonSystemItemCancel) { closeWith(null) }
        page.navigationItem.rightBarButtonItem =
            systemButton(UIBarButtonSystemItem.UIBarButtonSystemItemDone) { closeWith(picker.date) }
        val delegate = SwipedAway { answer(null) }
        sheet.presentationController?.delegate = delegate
        sheet.sheetPresentationController?.detents = listOf(justHighEnoughFor(picker))
        SystemSheet(sheet, delegate)
    }

private fun systemButton(
    item: UIBarButtonSystemItem,
    onTap: () -> Unit,
) = UIBarButtonItem(barButtonSystemItem = item, primaryAction = UIAction.actionWithHandler { onTap() })

private fun pageWith(picker: UIDatePicker): UIViewController {
    val page = UIViewController()
    page.view.backgroundColor = UIColor.systemBackgroundColor
    page.view.addSubview(picker)
    picker.translatesAutoresizingMaskIntoConstraints = false
    val room = page.view.safeAreaLayoutGuide
    NSLayoutConstraint.activateConstraints(
        listOf(
            picker.topAnchor.constraintEqualToAnchor(room.topAnchor),
            picker.centerXAnchor.constraintEqualToAnchor(room.centerXAnchor),
            picker.widthAnchor.constraintLessThanOrEqualToAnchor(room.widthAnchor, multiplier = 1.0, constant = -2 * SIDE_MARGIN),
        ),
    )
    return page
}

@OptIn(ExperimentalForeignApi::class)
private fun justHighEnoughFor(picker: UIDatePicker): UISheetPresentationControllerDetent =
    UISheetPresentationControllerDetent.customDetentWithIdentifier(null) { context ->
        val height = picker.systemLayoutSizeFittingSize(UILayoutFittingCompressedSize.readValue()).useContents { height }
        minOf(height + BAR_AND_MARGIN, context?.maximumDetentValue ?: Double.MAX_VALUE)
    }

private class SwipedAway(
    private val onSwipedAway: () -> Unit,
) : NSObject(),
    UIAdaptivePresentationControllerDelegateProtocol {
    override fun presentationControllerDidDismiss(presentationController: UIPresentationController) = onSwipedAway()
}

/** In points: the space beside the picker, and the sheet's own bar with a little room under the picker. */
private const val SIDE_MARGIN = 16.0
private const val BAR_AND_MARGIN = 72.0
