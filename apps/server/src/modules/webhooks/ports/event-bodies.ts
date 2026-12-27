/** An event a body is written for. */
export interface EventToTell {
  readonly familyId: string;
  readonly type: string;
  readonly happenedAt: Date;
  /** The ids it names, by field. */
  readonly ids: Readonly<Record<string, unknown>>;
}

/** Writes the requests' bodies (docs/integrations/webhooks.md#the-request). */
export interface EventBodies {
  of(event: EventToTell): string;
  /** The event **Send a test** sends. */
  ofTest(familyId: string, at: Date): { readonly type: string; readonly body: string };
}
