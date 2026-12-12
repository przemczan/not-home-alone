/**
 * Something that happened in a module's domain, which other modules may react to
 * (docs/architecture/decisions/0004-module-layers.md). A module's domain layer subclasses it once
 * per kind of event; subscribers pick events by that class.
 */
export abstract class DomainEvent {
  readonly occurredAt: Date;

  constructor(occurredAt: Date = new Date()) {
    this.occurredAt = occurredAt;
  }
}
