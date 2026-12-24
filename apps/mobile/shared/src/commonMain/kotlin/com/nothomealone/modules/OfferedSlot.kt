package com.nothomealone.modules

/**
 * The first [slot] the [registered] modules offer whose module is open to the member ([access]) with the permission
 * the slot [needs]; null for none, or while the modules load ([access] null).
 */
fun <Slot : Any> firstOfferedSlot(
    registered: List<ModuleEntry>,
    access: Map<String, ModuleAccess>?,
    needs: (Slot) -> ModulePermission,
    slot: (ModuleEntry) -> Slot?,
): Slot? {
    if (access == null) return null
    return registered.firstNotNullOfOrNull { entry ->
        val offered = slot(entry) ?: return@firstNotNullOfOrNull null
        val open = access[entry.key] as? ModuleAccess.Open ?: return@firstNotNullOfOrNull null
        offered.takeIf { open.permission.covers(needs(it)) }
    }
}
