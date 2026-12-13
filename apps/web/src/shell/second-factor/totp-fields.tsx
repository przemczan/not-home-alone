import {
  problemTypes,
  type SecondFactorFailure,
  type TotpEnrolment,
} from "@nothomealone/contracts";
import { CodeInput, QrCodePanel, type CodeInputProps } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { ApiProblem } from "../../api/client.ts";

/** Why the server refused a second-factor code, or undefined for any other error. */
export function secondFactorFailureOf(error: unknown): SecondFactorFailure | undefined {
  if (!(error instanceof ApiProblem) || error.problem.type !== problemTypes.secondFactorFailed) {
    return undefined;
  }
  return error.problem.reasons?.includes("enrolment-expired") === true
    ? "enrolment-expired"
    : "wrong-code";
}

/** The 6 digits of an authenticator app's code, each box named in the page's language. */
export function TotpCodeInput(props: Omit<CodeInputProps, "length" | "digitLabel">) {
  const { t } = useTranslation("accounts");
  return (
    <CodeInput
      {...props}
      length={6}
      digitLabel={(position, length) => t("secondFactor.digit", { position, length })}
    />
  );
}

/** A new authenticator app's QR code to scan, and its setup key for an app that can't. */
export function TotpQrCode({ enrolment }: { readonly enrolment: TotpEnrolment }) {
  const { t } = useTranslation("accounts");
  return (
    <QrCodePanel
      qrCode={enrolment.qrCode}
      alt={t("secondFactor.qrCodeAlt")}
      description={t("secondFactor.qrCodeHint")}
      setupKey={enrolment.setupKey}
      setupKeyLabel={t("secondFactor.setupKey")}
      copyMessages={{
        copy: () => t("secondFactor.copySetupKey"),
        copied: t("secondFactor.copied"),
        failed: () => t("secondFactor.copySetupKeyFailed"),
      }}
    />
  );
}
