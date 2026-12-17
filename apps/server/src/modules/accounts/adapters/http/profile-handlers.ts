import { emailConfirmationRoutes, profileRoutes } from "@nothomealone/contracts";
import type { Clock } from "../../../../platform/clock.ts";
import { clientAddressKey, RateLimiter } from "../../../../platform/http/rate-limit.ts";
import { auditOriginOf } from "../../../../platform/http/request-context.ts";
import { handle, type RouteHandlers } from "../../../../platform/http/routes.ts";
import type { RemoveAvatar, SetAvatar } from "../../application/avatars.ts";
import type { ChangeEmail } from "../../application/change-email.ts";
import type { ConfirmEmail } from "../../application/confirm-email.ts";
import type { EmailConfirmations } from "../../application/email-confirmations.ts";
import type { ReadProfile } from "../../application/read-profile.ts";
import type { SendEmailConfirmation } from "../../application/send-email-confirmation.ts";
import type { SignInMethodCounter } from "../../application/sign-in-method-count.ts";
import type { UpdateProfile } from "../../application/update-profile.ts";
import type { UseLinkedEmail } from "../../application/use-linked-email.ts";
import type { Member } from "../../domain/member.ts";
import { profileBody, signedInCaller } from "./bodies.ts";
import { answeringProblems } from "./problems.ts";

/** The profile: the member's own, and that of a member they manage (0012, 0013). */
export interface ProfileServices {
  readonly readProfile: ReadProfile;
  readonly updateProfile: UpdateProfile;
  readonly changeEmail: ChangeEmail;
  readonly sendEmailConfirmation: SendEmailConfirmation;
  readonly confirmEmail: ConfirmEmail;
  readonly useLinkedEmail: UseLinkedEmail;
  readonly emailConfirmations: EmailConfirmations;
  readonly setAvatar: SetAvatar;
  readonly removeAvatar: RemoveAvatar;
  readonly signInMethods: SignInMethodCounter;
}

/**
 * docs/accounts-and-access/decisions/0027-confirmed-email.md: at most 20 confirmation links opened a
 * minute per address, as for set-up links, so tokens can't be guessed.
 */
const confirmationLinkRules = [{ limit: 20, windowMs: 60 * 1000 }];

/**
 * The profile routes, and the public end of email confirmation links. The member's own routes are
 * the managed ones on the caller themselves, so both keep the same rules; the language is on the
 * own route alone, as the contracts take it.
 */
export function createProfileHandlers(services: ProfileServices, clock: Clock): RouteHandlers {
  const { emailConfirmations } = services;
  const confirmationLinkUses = new RateLimiter(confirmationLinkRules, clock);
  const bodyOf = (member: Member) =>
    profileBody(member, services.signInMethods.countFor(member), {
      pendingEmail: emailConfirmations.pendingEmailOf(member),
      confirmationAvailable: emailConfirmations.isAvailable(),
    });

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
      answeringProblems(async () => {
        const member = await services.changeEmail.execute(
          signedInCaller(context),
          body.email,
          auditOriginOf(context),
        );
        return { status: 200, body: bodyOf(member) };
      }),
    ),

    ...handle(profileRoutes.sendEmailConfirmation, (_input, context) =>
      answeringProblems(async () => {
        const member = await services.sendEmailConfirmation.execute(
          signedInCaller(context),
          auditOriginOf(context),
        );
        return { status: 200, body: bodyOf(member) };
      }),
    ),

    ...handle(profileRoutes.useLinkedEmail, ({ body }, context) =>
      answeringProblems(() => {
        const member = services.useLinkedEmail.execute(
          signedInCaller(context),
          body.ssoLinkId,
          auditOriginOf(context),
        );
        return { status: 200, body: bodyOf(member) };
      }),
    ),

    ...handle(emailConfirmationRoutes.confirmEmail, ({ body }, context) =>
      answeringProblems(() => {
        const address = clientAddressKey(context.clientAddress);
        confirmationLinkUses.assertAllowed(address);
        confirmationLinkUses.record(address);
        services.confirmEmail.execute(context.familyId, body.token, auditOriginOf(context));
        return { status: 204 };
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
