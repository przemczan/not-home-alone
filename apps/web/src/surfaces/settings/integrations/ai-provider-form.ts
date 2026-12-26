import {
  aiProviderConnectionSchema,
  type AiProvider,
  type AiProviderConnection,
  type AiProviderKind,
} from "@nothomealone/contracts";

/** The dialog's fields as they are typed. */
export interface AiProviderForm {
  readonly kind: AiProviderKind;
  readonly address: string;
  readonly homeNetwork: boolean;
  readonly key: string;
  readonly model: string;
}

/** The fields' problems, each the end of its text's key under `aiProvider.form`. */
export interface AiProviderFormProblems {
  readonly address?: "addressInvalid" | "addressNeedsHome";
  readonly key?: "keyRequired" | "keyInvalid";
}

export function formOf(provider: AiProvider | null): AiProviderForm {
  return {
    kind: provider?.kind ?? "claude",
    address: provider?.address ?? "",
    homeNetwork: provider?.homeNetwork ?? false,
    key: "",
    model: provider?.model ?? "",
  };
}

/** The address as the server keeps it: null for Claude, undefined while it isn't one. */
export function addressOf({ kind, address }: AiProviderForm): string | null | undefined {
  if (kind === "claude") return null;
  return aiProviderConnectionSchema.shape.address.safeParse(address).data;
}

/** Whether the form still leads where the saved key belongs, so the key can be left out. */
export function keepsSavedKey(form: AiProviderForm, provider: AiProvider | null): boolean {
  return (
    provider?.keySet === true && provider.kind === form.kind && provider.address === addressOf(form)
  );
}

/** The form's connection, or what stops it from being one. */
export function connectionOf(
  form: AiProviderForm,
  provider: AiProvider | null,
):
  | { readonly connection: AiProviderConnection }
  | { readonly connection: undefined; readonly problems: AiProviderFormProblems } {
  const { kind } = form;
  const address = addressOf(form);
  const homeNetwork = kind === "openai-compatible" && form.homeNetwork;
  const key = form.key.trim();
  const keyKept = key === "" && keepsSavedKey(form, provider);

  const addressProblem =
    address === undefined
      ? "addressInvalid"
      : address?.startsWith("http://") === true && !homeNetwork
        ? "addressNeedsHome"
        : undefined;
  const keyProblem =
    key === ""
      ? kind === "claude" && !keyKept
        ? "keyRequired"
        : undefined
      : aiProviderConnectionSchema.shape.key.safeParse(key).success
        ? undefined
        : "keyInvalid";
  if (address === undefined || addressProblem !== undefined || keyProblem !== undefined) {
    return {
      connection: undefined,
      problems: {
        ...(addressProblem === undefined ? {} : { address: addressProblem }),
        ...(keyProblem === undefined ? {} : { key: keyProblem }),
      },
    };
  }
  return {
    connection: {
      kind,
      address,
      homeNetwork,
      ...(keyKept ? {} : { key: key === "" ? null : key }),
    },
  };
}
