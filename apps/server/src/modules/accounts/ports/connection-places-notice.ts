/**
 * Tells the members who let connections know which places they are at that one more connection may know
 * (docs/integrations/decisions/0008-places-for-connections.md#the-choice). It neither throws nor holds up the caller: a
 * failure is logged where it is wired.
 */
export interface ConnectionPlacesNotice {
  connectionMayKnow(
    familyId: string,
    connection: { readonly id: string; readonly name: string },
  ): void;
}
