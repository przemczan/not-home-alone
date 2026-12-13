// Accounts is part of the core: always on, never one of the switchable modules.
export {
  createAccountsModule,
  type AccountsModule,
  type AccountsModuleDependencies,
} from "./accounts.module.ts";
export type { IssuedSetupLink } from "./application/issue-first-admin-setup-link.ts";
export type { ListMembers } from "./application/list-members.ts";
export { AdminAlreadyExists } from "./domain/errors.ts";
export type { Member, Role } from "./domain/member.ts";
export type { AvatarProcessor } from "./ports/avatar-processor.ts";
export type { PasswordHasher } from "./ports/password-hasher.ts";
