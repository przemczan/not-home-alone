import {
  emailConfirmationRoutes,
  problemTypes,
  profileRoutes,
  type MemberProfileChange,
  type OwnProfileChange,
  type Profile,
} from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { calendarQueryKey } from "./calendar.ts";
import { ApiProblem, callRoute } from "./client.ts";
import { membersQueryKey } from "./members.ts";
import { sessionQueryKey } from "./session.ts";
import { uploadFile } from "./uploads.ts";

export const ownProfileQueryKey = ["own-profile"] as const;

export const memberProfileQueryKey = (memberId: string) => ["member-profile", memberId] as const;

/** The signed-in member's whole profile, their email and language too. */
export function useOwnProfile() {
  return useQuery({
    queryKey: ownProfileQueryKey,
    queryFn: () => callRoute(profileRoutes.getOwnProfile),
  });
}

/** The profile of a member the caller manages: a Parent a Child's, an admin anyone's. */
export function useMemberProfile(memberId: string) {
  return useQuery({
    queryKey: memberProfileQueryKey(memberId),
    queryFn: () => callRoute(profileRoutes.getMemberProfile, { params: { memberId } }),
  });
}

/**
 * Keeps the profile the server answered, and asks again for what shows it elsewhere: the members'
 * list, the calendar, whose birthdays show the name and the birthday, and for the member's own the
 * session, which the header's avatar and the language read.
 */
function useRememberProfile(own: boolean) {
  const queryClient = useQueryClient();
  return async (profile: Profile) => {
    queryClient.setQueryData(own ? ownProfileQueryKey : memberProfileQueryKey(profile.id), profile);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: membersQueryKey }),
      queryClient.invalidateQueries({ queryKey: calendarQueryKey }),
      own ? queryClient.invalidateQueries({ queryKey: sessionQueryKey }) : undefined,
    ]);
  };
}

/** Changes the member's own display name, username, language, colour or birthday. */
export function useUpdateOwnProfile() {
  const remember = useRememberProfile(true);
  return useMutation({
    mutationFn: (change: OwnProfileChange) =>
      callRoute(profileRoutes.updateOwnProfile, { body: change }),
    onSuccess: remember,
  });
}

/**
 * Adds, changes or removes the member's own email; a new one waits to be confirmed, and its link
 * goes out when a mail server is set. Needs a recent sign-in. A link the mail server didn't take
 * still leaves the email waiting, so the profile is asked again then.
 */
export function useChangeOwnEmail() {
  const queryClient = useQueryClient();
  const remember = useRememberProfile(true);
  return useMutation({
    mutationFn: (email: string | null) =>
      callRoute(profileRoutes.changeOwnEmail, { body: { email } }),
    onSuccess: remember,
    onError: async (error) => {
      if (error instanceof ApiProblem && error.problem.type === problemTypes.emailSendingFailed) {
        await queryClient.invalidateQueries({ queryKey: ownProfileQueryKey });
      }
    },
  });
}

/**
 * Sends a new confirmation link to the member's waiting email; every older one stops working. A
 * failed send may still have voided the older link, so the profile is asked again then.
 */
export function useSendEmailConfirmation() {
  const queryClient = useQueryClient();
  const remember = useRememberProfile(true);
  return useMutation({
    mutationFn: () => callRoute(profileRoutes.sendEmailConfirmation),
    onSuccess: remember,
    onError: () => queryClient.invalidateQueries({ queryKey: ownProfileQueryKey }),
  });
}

/**
 * Makes a linked sign-in's verified email the member's confirmed one, without a link. Needs a
 * recent sign-in.
 */
export function useTakeLinkedEmail() {
  const remember = useRememberProfile(true);
  return useMutation({
    mutationFn: (ssoLinkId: string) =>
      callRoute(profileRoutes.useLinkedEmail, { body: { ssoLinkId } }),
    onSuccess: remember,
  });
}

/**
 * Opens an email confirmation link: posts its token once (a query, so a second mount, as in
 * StrictMode, shares the one request and nothing asks it again), and then asks the member's own
 * profile again, should they be signed in. Answers true once the email is confirmed.
 */
export function useConfirmEmail(token: string) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ["email-confirmation", token],
    queryFn: async () => {
      await callRoute(emailConfirmationRoutes.confirmEmail, { body: { token } });
      await queryClient.invalidateQueries({ queryKey: ownProfileQueryKey });
      return true;
    },
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

/** Changes a managed member's display name, username, colour or birthday. */
export function useUpdateMemberProfile(memberId: string) {
  const remember = useRememberProfile(false);
  return useMutation({
    mutationFn: (change: MemberProfileChange) =>
      callRoute(profileRoutes.updateMemberProfile, { params: { memberId }, body: change }),
    onSuccess: remember,
  });
}

/**
 * Uploads a photo and makes it the avatar: the member's own, or that of a member the caller
 * manages when `memberId` is given.
 */
export function useSetAvatar(memberId?: string) {
  const remember = useRememberProfile(memberId === undefined);
  return useMutation({
    mutationFn: async (photo: File) => {
      const fileId = await uploadFile(photo);
      return memberId === undefined
        ? callRoute(profileRoutes.setOwnAvatar, { body: { fileId } })
        : callRoute(profileRoutes.setMemberAvatar, { params: { memberId }, body: { fileId } });
    },
    onSuccess: remember,
  });
}

/** Removes the avatar photo, so the initials show in the member's colour. */
export function useRemoveAvatar(memberId?: string) {
  const remember = useRememberProfile(memberId === undefined);
  return useMutation({
    mutationFn: () =>
      memberId === undefined
        ? callRoute(profileRoutes.removeOwnAvatar)
        : callRoute(profileRoutes.removeMemberAvatar, { params: { memberId } }),
    onSuccess: remember,
  });
}
