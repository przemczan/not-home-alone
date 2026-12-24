package com.nothomealone.documents.ui

import com.nothomealone.documents.data.DocumentCategory
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_categories_car
import com.nothomealone.resources.documents_categories_contracts
import com.nothomealone.resources.documents_categories_health
import com.nothomealone.resources.documents_categories_home
import com.nothomealone.resources.documents_categories_identity
import com.nothomealone.resources.documents_categories_insurance
import com.nothomealone.resources.documents_categories_money
import com.nothomealone.resources.documents_categories_other
import com.nothomealone.resources.documents_categories_school_and_work
import com.nothomealone.resources.documents_categories_warranties
import com.nothomealone.resources.ic_car
import com.nothomealone.resources.ic_door_open
import com.nothomealone.resources.ic_file
import com.nothomealone.resources.ic_graduation_cap
import com.nothomealone.resources.ic_heart_pulse
import com.nothomealone.resources.ic_id_card
import com.nothomealone.resources.ic_receipt_text
import com.nothomealone.resources.ic_signature
import com.nothomealone.resources.ic_umbrella
import com.nothomealone.resources.ic_wallet
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource

/** The category's name in the member's language. */
internal val DocumentCategory.label: StringResource
    get() =
        when (this) {
            DocumentCategory.Warranties -> Res.string.documents_categories_warranties
            DocumentCategory.Insurance -> Res.string.documents_categories_insurance
            DocumentCategory.Car -> Res.string.documents_categories_car
            DocumentCategory.Home -> Res.string.documents_categories_home
            DocumentCategory.Identity -> Res.string.documents_categories_identity
            DocumentCategory.Health -> Res.string.documents_categories_health
            DocumentCategory.Money -> Res.string.documents_categories_money
            DocumentCategory.Contracts -> Res.string.documents_categories_contracts
            DocumentCategory.SchoolAndWork -> Res.string.documents_categories_school_and_work
            DocumentCategory.Other -> Res.string.documents_categories_other
        }

internal val DocumentCategory.icon: DrawableResource
    get() =
        when (this) {
            DocumentCategory.Warranties -> Res.drawable.ic_receipt_text
            DocumentCategory.Insurance -> Res.drawable.ic_umbrella
            DocumentCategory.Car -> Res.drawable.ic_car
            DocumentCategory.Home -> Res.drawable.ic_door_open
            DocumentCategory.Identity -> Res.drawable.ic_id_card
            DocumentCategory.Health -> Res.drawable.ic_heart_pulse
            DocumentCategory.Money -> Res.drawable.ic_wallet
            DocumentCategory.Contracts -> Res.drawable.ic_signature
            DocumentCategory.SchoolAndWork -> Res.drawable.ic_graduation_cap
            DocumentCategory.Other -> Res.drawable.ic_file
        }
