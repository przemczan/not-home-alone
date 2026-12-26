/**
 * Tells a member an assistant was connected to their account, so one they didn't make is noticed.
 * It neither throws nor holds up the caller: a failure is logged where it is wired.
 */
export interface AssistantConnectedNotice {
  assistantConnected(connected: { readonly memberId: string; readonly name: string }): void;
}
