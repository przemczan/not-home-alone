/** The members' app sessions on phones of their own, which reminders count on to send. */
export interface AppSessions {
  /** The ids of the member's that haven't ended. */
  liveOf(memberId: string): readonly string[];
}
