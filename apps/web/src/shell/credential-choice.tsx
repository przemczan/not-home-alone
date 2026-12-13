import { RadioGroup } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { passkeysSupported } from "../api/passkey-ceremony.ts";

interface CredentialChoiceProps {
  readonly value: "passkey" | "password";
  readonly onChange: (value: "passkey" | "password") => void;
}

/**
 * How a new member signs in, on their set-up link or when joining: a passkey the browser makes, or
 * a password. A browser that can't use passkeys says so, and leaves only the password.
 */
export function CredentialChoice({ value, onChange }: CredentialChoiceProps) {
  const { t } = useTranslation("accounts");
  const [supported] = useState(passkeysSupported);
  return (
    <RadioGroup
      label={t("credentialChoice.label")}
      value={value}
      onChange={(chosen) => {
        onChange(chosen === "passkey" ? "passkey" : "password");
      }}
      options={[
        {
          value: "passkey",
          label: t("credentialChoice.passkey"),
          description: supported
            ? t("credentialChoice.passkeyHint")
            : t("credentialChoice.unsupported"),
          disabled: !supported,
        },
        {
          value: "password",
          label: t("credentialChoice.password"),
          description: t("credentialChoice.passwordHint"),
        },
      ]}
    />
  );
}
