import {
  avatarRefusals,
  problemTypes,
  type ShownMemberColour,
  type Profile,
} from "@nothomealone/contracts";
import { Alert, Avatar, Button, Card, Icon } from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { ApiProblem } from "../../api/client.ts";
import { useRemoveAvatar, useSetAvatar } from "../../api/profile.ts";
import { commonErrorKey, problemTypeOf } from "../errors.ts";

/** The photos the server makes an avatar from. */
const ACCEPTED_TYPES = "image/jpeg,image/png,image/webp";

interface AvatarFieldProps {
  readonly profile: Profile;
  /** The colour the form shows now, so the preview follows the choice before it is saved. */
  readonly colour: ShownMemberColour;
  /** Whose avatar: the member's own, or a managed member's by their id. */
  readonly memberId: string | undefined;
}

/**
 * The avatar: the photo, or the initials in the member's colour, with buttons to upload a photo
 * and remove it. Each takes effect at once, apart from the rest of the profile.
 */
export function AvatarField({ profile, colour, memberId }: AvatarFieldProps) {
  const { t } = useTranslation("accounts");
  const fileInput = useRef<HTMLInputElement>(null);
  const setAvatar = useSetAvatar(memberId);
  const removeAvatar = useRemoveAvatar(memberId);
  const pending = setAvatar.isPending || removeAvatar.isPending;
  const error = avatarError(setAvatar.error ?? removeAvatar.error, t);

  return (
    <Card title={t("profile.avatar.title")}>
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar
            name={profile.displayName}
            color={colour}
            {...(profile.avatarUrl === null ? {} : { src: profile.avatarUrl })}
            size="xl"
          />
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                iconLeft={<Icon name="upload" size={14} />}
                loading={setAvatar.isPending}
                disabled={pending}
                onClick={() => {
                  fileInput.current?.click();
                }}
              >
                {t("profile.avatar.upload")}
              </Button>
              {profile.avatarUrl === null ? null : (
                <Button
                  variant="danger-ghost"
                  loading={removeAvatar.isPending}
                  disabled={pending}
                  onClick={() => {
                    setAvatar.reset();
                    removeAvatar.mutate();
                  }}
                >
                  {t("profile.avatar.remove")}
                </Button>
              )}
            </div>
            <p className="m-0 type-body-sm text-muted-foreground">{t("profile.avatar.hint")}</p>
          </div>
          {/* The Upload photo button opens it; it is no stop of its own. */}
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPTED_TYPES}
            aria-label={t("profile.avatar.file")}
            aria-hidden="true"
            tabIndex={-1}
            className="sr-only"
            onChange={(event) => {
              const photo = event.target.files?.[0];
              // Cleared, so choosing the same photo again uploads it again.
              event.target.value = "";
              if (photo === undefined) return;
              removeAvatar.reset();
              setAvatar.mutate(photo);
            }}
          />
        </div>
        {error === undefined ? null : <Alert tone="danger">{error}</Alert>}
      </div>
    </Card>
  );
}

/** Why the photo didn't become the avatar, or why removing it failed. */
function avatarError(error: Error | null, t: TFunction<"accounts">): string | undefined {
  if (error === null) return undefined;
  switch (problemTypeOf(error)) {
    case problemTypes.avatarUnusable: {
      const reasons = error instanceof ApiProblem ? error.problem.reasons : undefined;
      const known = avatarRefusals.filter((reason) => reasons?.includes(reason) === true);
      return known.length === 0
        ? t("profile.avatar.unusable.generic")
        : known.map((reason) => t(`profile.avatar.unusable.${reason}`)).join(" ");
    }
    case problemTypes.uploadTooLarge:
      return t("profile.avatar.tooLarge");
    case problemTypes.storageNearlyFull:
      return t("profile.avatar.storageFull");
    case problemTypes.forbidden:
      return t("profile.errors.forbidden");
    default:
      return t(commonErrorKey(error), { ns: "common" });
  }
}
