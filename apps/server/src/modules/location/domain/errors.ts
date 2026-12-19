/** An error of location's own rules, which the HTTP adapter answers with its problem. */
export class LocationError extends Error {}

/** A member named in the sharing settings who is unknown, removed, without view or the caller. */
export class LocationMemberNotAllowed extends LocationError {
  readonly memberIds: readonly string[];

  constructor(memberIds: readonly string[]) {
    super("These members can't be shared with: they need view or edit on location.");
    this.memberIds = memberIds;
  }
}

/** A Child without control asked to pause or stop sharing. */
export class ChildWithoutControl extends LocationError {
  constructor() {
    super("A Parent decides about this Child's location: they can't pause or stop sharing.");
  }
}

/** A shared device's session asked to share with someone who doesn't see the member now. */
export class SharedDevice extends LocationError {
  constructor() {
    super("Sharing can't be switched on, or shared with anyone new, from a shared device.");
  }
}

export class InvalidTemporaryShare extends LocationError {}

export class TemporaryShareNotFound extends LocationError {
  constructor() {
    super("There is no such temporary share of yours that hasn't ended.");
  }
}

export class LocationMemberNotFound extends LocationError {
  constructor() {
    super("There is no such member in the family.");
  }
}

/** Only a Parent sets a Child's "Decides about their own location", and only a Child's. */
export class ControlNotAllowed extends LocationError {}
