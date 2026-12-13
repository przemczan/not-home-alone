/** The alert an admin reset sends (docs/accounts-and-access/decisions/0024-server-commands-in-audit-log.md). */
export interface AdminResetAlertRequest {
  readonly familyId: string;
  /** The reset admin, named by their display name at the time. */
  readonly admin: { readonly id: string; readonly displayName: string };
  /** Every other admin who is neither disabled nor removed. */
  readonly otherAdminIds: readonly string[];
}

/**
 * Tells the other admins that an admin was reset, through the platform's notifications. It settles
 * once sent and never rejects: a delivery failure is logged where it is wired, as the reset never
 * fails for it.
 */
export interface AdminResetAlert {
  adminReset(request: AdminResetAlertRequest): Promise<void>;
}
