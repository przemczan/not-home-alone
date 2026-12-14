import type { UpdateReason } from "../protocol.ts";

/** Why a release is refused, as the status file's reason code. */
export class ReleaseRefusal extends Error {
  override readonly name = "ReleaseRefusal";
  readonly reason: UpdateReason;

  constructor(reason: UpdateReason, message: string) {
    super(message);
    this.reason = reason;
  }
}
