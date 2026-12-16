package com.nothomealone.shoppinglist.data

import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.modules.ModulePermission

/**
 * What the signed-in member may do in the shopping list (shopping-list spec › Who may do what), so the
 * screens hide what they may not; the server refuses it either way. Seeing the lists and pinning one for
 * oneself need only the module's view permission; every other change needs edit ([canEdit]). An archived
 * list's name and items are read-only until restored. Deleting an item or a list is its adder's or owner's,
 * a Parent's or an admin's.
 */
data class ShoppingPermissions(
    /** The signed-in member's id; null while signed out. */
    val memberId: String?,
    /** Whether the member has edit on the module, not only view. */
    val canEdit: Boolean,
    /** Whether the member is a Parent or an admin, who may delete what others added. */
    val isParentOrAdmin: Boolean,
) {
    val mayCreateList: Boolean get() = canEdit
    val mayChangeFavourites: Boolean get() = canEdit
    val mayRemoveHistory: Boolean get() = canEdit
    val mayChangeCategoryOrder: Boolean get() = canEdit

    /** Pinning is the member's own: view is enough. */
    val mayPin: Boolean get() = memberId != null

    /** Adding, ticking, unticking and editing items, clearing the bought ones and renaming the list. */
    fun mayChangeItems(list: ShoppingList): Boolean = canEdit && !list.archived

    fun mayRename(list: ShoppingList): Boolean = mayChangeItems(list)

    fun mayClearBought(list: ShoppingList): Boolean = mayChangeItems(list)

    /** Only the owner shares their private list, and never back. */
    fun mayShare(list: ShoppingList): Boolean = canEdit && list.isPrivate && list.ownerId == memberId

    fun mayArchiveOrRestore(list: ShoppingList): Boolean = canEdit

    fun mayDeleteList(list: ShoppingList): Boolean = canEdit && mayDeleteWhatWasMadeBy(list.ownerId)

    fun mayDeleteItem(
        list: ShoppingList,
        item: ShoppingItem,
    ): Boolean = mayChangeItems(list) && mayDeleteWhatWasMadeBy(item.addedBy)

    private fun mayDeleteWhatWasMadeBy(memberId: String): Boolean = memberId == this.memberId || isParentOrAdmin

    companion object {
        /** Nothing but seeing, as before the modules and the session are known. */
        val None = ShoppingPermissions(memberId = null, canEdit = false, isParentOrAdmin = false)

        fun of(
            session: SessionState,
            permission: ModulePermission?,
        ): ShoppingPermissions {
            val member = (session as? SessionState.SignedIn)?.member ?: return None
            return ShoppingPermissions(
                memberId = member.id,
                canEdit = permission == ModulePermission.Edit,
                isParentOrAdmin = member.role == MemberRole.Parent || member.isAdmin,
            )
        }
    }
}
