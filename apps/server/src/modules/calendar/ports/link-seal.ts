/** Encrypts an outside calendar's link, so the database alone doesn't give it away. */
export interface LinkSeal {
  seal(link: string, calendarId: string): Buffer;
  /** The link, or undefined when it can't be opened, such as after the secret key changed. */
  open(sealed: Uint8Array, calendarId: string): string | undefined;
}
