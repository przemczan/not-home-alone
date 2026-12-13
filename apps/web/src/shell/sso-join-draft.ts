import { z } from "zod";

/**
 * What the invitee gave before leaving for an SSO provider to join: the invitation's token and the
 * username and display name they typed. A failed join comes back to `/join?error=…` without the
 * link's fragment, so the page takes them from here instead. Kept in the tab's session storage
 * only, and forgotten once the member is signed in or the invitation no longer works.
 */
const draftSchema = z.object({
  token: z.string().min(1),
  username: z.string(),
  displayName: z.string(),
});
export type SsoJoinDraft = z.infer<typeof draftSchema>;

export const SSO_JOIN_DRAFT_KEY = "nha.sso-join";

/** The draft kept before leaving for the provider, if any. */
export function readSsoJoinDraft(): SsoJoinDraft | undefined {
  try {
    const text = window.sessionStorage.getItem(SSO_JOIN_DRAFT_KEY);
    if (text === null) return undefined;
    const parsed = draftSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : undefined;
  } catch {
    // Storage blocked, or not JSON: as if there were none.
    return undefined;
  }
}

export function keepSsoJoinDraft(draft: SsoJoinDraft): void {
  try {
    window.sessionStorage.setItem(SSO_JOIN_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Storage blocked: a failed join then asks for the link again.
  }
}

export function forgetSsoJoinDraft(): void {
  try {
    window.sessionStorage.removeItem(SSO_JOIN_DRAFT_KEY);
  } catch {
    // Storage blocked: nothing was kept.
  }
}
