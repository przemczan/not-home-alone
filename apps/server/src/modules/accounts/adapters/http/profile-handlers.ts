import { profileRoutes } from "@nothomealone/contracts";
import { auditOriginOf } from "../../../../platform/http/request-context.ts";
import { handle, type RouteHandlers } from "../../../../platform/http/routes.ts";
import type { RemoveAvatar, SetAvatar } from "../../application/avatars.ts";
import type { ChangeEmail } from "../../application/change-email.ts";
import type { ReadProfile } from "../../application/read-profile.ts";
import type { SignInMethodCounter } from "../../application/sign-in-method-count.ts";
import type { UpdateProfile } from "../../application/update-profile.ts";
import type { Member } from "../../domain/member.ts";
import { profileBody, signedInCaller } from "./bodies.ts";
import { answeringProblems } from "./problems.ts";

/** The profile: the member's own, and that of a member they manage (0012, 0013). */
export interface ProfileServices {
  readonly readProfile: ReadProfile;
  readonly updateProfile: UpdateProfile;
  readonly changeEmail: ChangeEmail;
  readonly setAvatar: SetAvatar;
  readonly removeAvatar: RemoveAvatar;
  readonly signInMethods: SignInMethodCounter;
}

/**
 * The profile routes. The member's own routes are the managed ones on the caller themselves, so
 * both keep the same rules; the language is on the own route alone, as the contracts take it.
 */
export function createProfileHandlers(services: ProfileServices): RouteHandlers {
  const bodyOf = (member: Member) => profileBody(member, services.signInMethods.countFor(member));

  return {
    ...handle(profileRoutes.getOwnProfile, (_input, context) =>
      answeringProblems(() => {
        const caller = signedInCaller(context);
        const member = services.readProfile.execute(caller, caller.memberId);
        return { status: 200, body: bodyOf(member) };
      }),
    ),

    ...handle(profileRoutes.updateOwnProfile, ({ body }, context) =>
      answeringProblems(() => {
        const caller = signedInCaller(context);
        const member = services.updateProfile.execute(
          caller,
          caller.memberId,
          body,
          auditOriginOf(context),
        );
        return { status: 200, body: bodyOf(member) };
      }),
    ),

    ...handle(profileRoutes.changeOwnEmail, ({ body }, context) =>
      answeringProblems(() => {
        const member = services.changeEmail.execute(
          signedInCaller(context),
          body.email,
          auditOriginOf(context),
        );
        return { status: 200, body: bodyOf(member) };
      }),
    ),

    ...handle(profileRoutes.setOwnAvatar, ({ body }, context) =>
      answeringProblems(async () => {
        const caller = signedInCaller(context);
        const member = await services.setAvatar.execute(
          caller,
          caller.memberId,
          body.fileId,
          auditOriginOf(context),
        );
        return { status: 200, body: bodyOf(member) };
      }),
    ),

    ...handle(profileRoutes.removeOwnAvatar, (_input, context) =>
      answeringProblems(async () => {
        const caller = signedInCaller(context);
        const member = await services.removeAvatar.execute(
          caller,
          caller.memberId,
          auditOriginOf(context),
        );
        return { status: 200, body: bodyOf(member) };
      }),
    ),

    ...handle(profileRoutes.getMemberProfile, ({ params }, context) =>
      answeringProblems(() => {
        const member = services.readProfile.execute(signedInCaller(context), params.memberId);
        return { status: 200, body: bodyOf(member) };
      }),
    ),

    ...handle(profileRoutes.updateMemberProfile, ({ params, body }, context) =>
      answeringProblems(() => {
        const member = services.updateProfile.execute(
          signedInCaller(context),
          params.memberId,
          body,
          auditOriginOf(context),
        );
        return { status: 200, body: bodyOf(member) };
      }),
    ),

    ...handle(profileRoutes.setMemberAvatar, ({ params, body }, context) =>
      answeringProblems(async () => {
        const member = await services.setAvatar.execute(
          signedInCaller(context),
          params.memberId,
          body.fileId,
          auditOriginOf(context),
        );
        return { status: 200, body: bodyOf(member) };
      }),
    ),

    ...handle(profileRoutes.removeMemberAvatar, ({ params }, context) =>
      answeringProblems(async () => {
        const member = await services.removeAvatar.execute(
          signedInCaller(context),
          params.memberId,
          auditOriginOf(context),
        );
        return { status: 200, body: bodyOf(member) };
      }),
    ),
  };
}
