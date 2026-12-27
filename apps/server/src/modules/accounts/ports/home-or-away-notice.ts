/**
 * Tells the members who let connections know when they are home that one more connection may know
 * (docs/integrations/home-assistant.md#who-chooses). It neither throws nor holds up the caller: a
 * failure is logged where it is wired.
 */
export interface HomeOrAwayNotice {
  connectionMayKnow(
    familyId: string,
    connection: { readonly id: string; readonly name: string },
  ): void;
}
