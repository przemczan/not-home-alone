import type { Role } from "../domain/member.ts";

/** Which modules are on and what a member may do in them, which the platform keeps. */
export interface AssistantModuleAccess {
  isOn(moduleKey: string): boolean;
  permissionFor(
    member: { readonly memberId: string; readonly role: Role; readonly isAdmin: boolean },
    moduleKey: string,
  ): "edit" | "view" | "none";
}
