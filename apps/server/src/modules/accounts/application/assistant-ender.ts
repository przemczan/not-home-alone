import type { Connection } from "../domain/connection.ts";
import type { AssistantCodeRepository } from "../ports/assistant-repositories.ts";
import type { AuditActor, AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { ConnectionRepository } from "../ports/connection-repository.ts";
import { namedIn } from "./connections.ts";

/** Who ends an assistant, and from where. */
export interface EndedBy {
  readonly actor: AuditActor;
  readonly origin: AuditOrigin;
}

/**
 * Ends assistants inside the caller's transaction (docs/integrations/spec.md#what-ends-when): their
 * tokens stop working at once, each has its audit entry, and a code not used yet can't connect
 * another.
 */
export class AssistantEnder {
  readonly #connections: Pick<ConnectionRepository, "end" | "listActive" | "listActiveAssistants">;
  readonly #codes: Pick<AssistantCodeRepository, "removeUnused">;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly connections: Pick<ConnectionRepository, "end" | "listActive" | "listActiveAssistants">;
    readonly codes: Pick<AssistantCodeRepository, "removeUnused">;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
  }) {
    this.#connections = dependencies.connections;
    this.#codes = dependencies.codes;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
  }

  endAllOf(member: { readonly familyId: string; readonly memberId: string }, by: EndedBy): void {
    this.#codes.removeUnused(member.familyId, member.memberId);
    for (const assistant of this.#connections.listActiveAssistants(
      member.familyId,
      member.memberId,
    )) {
      this.end(assistant, by);
    }
  }

  endEveryone(familyId: string, by: EndedBy): void {
    this.#codes.removeUnused(familyId);
    for (const connection of this.#connections.listActive(familyId)) {
      if (connection.kind === "assistant") this.end(connection, by);
    }
  }

  end(assistant: Connection, { actor, origin }: EndedBy): void {
    this.#connections.end(assistant.familyId, assistant.id, this.#clock.now());
    this.#audit.record({
      type: "connection.ended",
      details: namedIn(assistant),
      actor,
      targetMemberId: assistant.memberId,
      outcome: "succeeded",
      origin,
    });
  }
}
