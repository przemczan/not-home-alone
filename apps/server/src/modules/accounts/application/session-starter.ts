import { randomUUID } from "node:crypto";
import type { Member } from "../domain/member.ts";
import { recentSignInUntil, type Session } from "../domain/session.ts";
import type { Clock } from "../ports/clock.ts";
import type { SessionRepository } from "../ports/session-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";

/** A member just signed in: the session and the token only the member's browser holds. */
export interface SignedIn {
  readonly token: string;
  readonly member: Member;
  readonly sessionId: string;
  readonly recentSignInUntil: Date;
}

/** Starts a session for a member who proved who they are; it counts as a recent sign-in. */
export class SessionStarter {
  readonly #sessions: SessionRepository;
  readonly #tokens: TokenGenerator;
  readonly #clock: Clock;

  constructor(sessions: SessionRepository, tokens: TokenGenerator, clock: Clock) {
    this.#sessions = sessions;
    this.#tokens = tokens;
    this.#clock = clock;
  }

  start(member: Member): SignedIn {
    const now = this.#clock.now();
    const token = this.#tokens.newToken();
    const session: Session = {
      id: randomUUID(),
      familyId: member.familyId,
      memberId: member.id,
      tokenHash: this.#tokens.hashOf(token),
      createdAt: now,
      lastUsedAt: now,
      recentSignInAt: now,
    };
    this.#sessions.add(session);
    return { token, member, sessionId: session.id, recentSignInUntil: recentSignInUntil(session) };
  }
}
