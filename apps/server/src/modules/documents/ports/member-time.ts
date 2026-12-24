/** Times on a member's own clock: their time zone's, else the family's. */
export interface MemberTime {
  /** The day it is for the member, as `YYYY-MM-DD`. */
  today(memberId: string): string;
  /** The moment the member's clock shows the hour on the day. */
  momentAt(day: string, hour: number, memberId: string): Date;
}
