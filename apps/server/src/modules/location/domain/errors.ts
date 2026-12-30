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

/** A Child without control asked to pause or stop sharing, or to choose what connections know. */
export class ChildWithoutControl extends LocationError {
  constructor() {
    super(
      "A Parent decides about this Child's location: they can't pause or stop sharing, or choose what connections may know.",
    );
  }
}

/** A shared device's session asked to share with someone who doesn't see the member now. */
export class SharedDevice extends LocationError {
  constructor() {
    super("Sharing can't be switched on, or shared with anyone new, from a shared device.");
  }
}

/** A session on a shared device asked to let connections know which places the member is at. */
export class ConnectionsChoiceFromSharedDevice extends LocationError {
  constructor() {
    super("Let connections know from a device of your own: a shared device can only turn it off.");
  }
}

/** A session on a shared device asked to use the member's location for their own reminders. */
export class OwnLocationFromSharedDevice extends LocationError {
  constructor() {
    super("A shared device never sends a location: switch this on from a device of your own.");
  }
}

/** A Child without control asked to use their location for their own reminders. */
export class OwnLocationWithoutControl extends LocationError {
  constructor() {
    super("This Child always shares their location, so their reminders work without the switch.");
  }
}

/** A person a reminder can't be about: unknown, removed, or not shown on the owner's map. */
export class ReminderPersonNotAllowed extends LocationError {
  readonly memberId: string;

  constructor(memberId: string) {
    super("A reminder can only be about you or someone your map shows.");
    this.memberId = memberId;
  }
}

/** A member with view alone asked for a reminder about themselves, which needs their location. */
export class OwnReminderNeedsEdit extends LocationError {
  constructor() {
    super("A reminder about yourself needs edit on location.");
  }
}

/** There is no such reminder of the caller's; another member's is answered the same. */
export class ReminderNotFound extends LocationError {
  constructor() {
    super("There is no such reminder of yours.");
  }
}

/** A link the caller may not open, such as one to a private note. */
export class ReminderLinkNotAvailable extends LocationError {
  constructor() {
    super("The reminder's link isn't one you may open.");
  }
}

export class TooManyReminders extends LocationError {
  constructor(most: number) {
    super(`You can have at most ${String(most)} reminders set at a time.`);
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

/** The member doesn't share their location with the caller now, so their history isn't theirs to see. */
export class NotSharedWithYou extends LocationError {
  constructor() {
    super("This member doesn't share their location with you now.");
  }
}

/** Only the member themselves, or a Parent for a Child without control, deletes their history. */
export class HistoryDeletionNotAllowed extends LocationError {
  constructor() {
    super(
      "Only the member themselves, or a Parent for a Child who doesn't decide about their own location, deletes their history.",
    );
  }
}

/** A history range whose end isn't after its start. */
export class InvalidHistoryRange extends LocationError {
  constructor() {
    super("`to` must be after `from`.");
  }
}

/** A family setting only an admin may read or change. */
export class LocationAdminOnly extends LocationError {
  constructor() {
    super("Only an admin may read or change the family's Location settings.");
  }
}

/** A map area the map file can't be cut for, such as a country code with no boxes. */
export class InvalidMapArea extends LocationError {}

/** The family has no map file yet (docs/location/maps.md#the-map-file). */
export class NoMapFile extends LocationError {
  constructor() {
    super("There is no map file yet: an admin picks an area first.");
  }
}

/** The map file asked for would leave less free space than the upload reserve. */
export class NotEnoughSpace extends LocationError {
  constructor() {
    super("This map would leave less free space than the upload reserve.");
  }
}

/** Location is paused or off, and turning it on this way would show the member to someone. */
export class LocationOff extends LocationError {
  constructor() {
    super("Your location is paused or off. Turn it on and choose who sees you first.");
  }
}

/** A pause of location has to end in the future. */
export class InvalidPause extends LocationError {
  constructor() {
    super("A pause must end in the future.");
  }
}

/** A map download runs already; one runs at a time. */
export class MapDownloadRunning extends LocationError {
  constructor() {
    super("A map download is running already.");
  }
}

/** No build fits the release's map style, or the place builds come from can't be reached. */
export class MapSourceUnavailable extends LocationError {}

/** The hosted map's own address search can't be reached or refuses, or the family has no key. */
export class AddressSearchUnavailable extends LocationError {}

/** The build changed under a running download (its ETag), so the cut file would mix two builds. */
export class MapSourceChanged extends LocationError {
  constructor() {
    super("The map build changed while it was downloaded.");
  }
}

/** A written map file failed its check, so it never replaced the one serving. */
export class MapCheckFailed extends LocationError {}

/** The caller asked the member's phone for a position within the last minute already. */
export class LocateTooSoon extends LocationError {
  /** When the caller may ask again, in whole seconds, at least 1. */
  readonly retryAfterSeconds: number;

  constructor(retryAfterMs: number) {
    super("You asked for this member's position a moment ago. Try again in a minute.");
    this.retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
  }
}

/** The member has no phone signed in to the app with push on, so "locate now" reaches nobody. */
export class NoPhoneToReach extends LocationError {
  constructor() {
    super("This member's phone can't be asked now. The position updates when it next sends.");
  }
}

/** There is no such place in the family, or it was deleted. */
export class PlaceNotFound extends LocationError {
  constructor() {
    super("There is no such place in the family.");
  }
}

/** Only a place's creator, a Parent or an admin deletes it. */
export class PlaceDeletionNotAllowed extends LocationError {
  constructor() {
    super("Only the member who added this place, a Parent or an admin deletes it.");
  }
}

/** Only a Parent ticks a place for connections, as it changes what they know of everyone. */
export class PlaceTickNotAllowed extends LocationError {
  constructor() {
    super("Only a Parent chooses which places connections may know about.");
  }
}

/** An alert list that can't be stored as it is, such as a place and a person named twice. */
export class InvalidPlaceAlerts extends LocationError {}

/** Why a check-in can't be posted to the family chat: Chat is off, or the sender can't post in it. */
export type CheckInChatRefusal = "switched-off" | "permission-too-low";

/** A check-in asked to be posted to the family chat, which the sender can't post to now. */
export class CheckInChatRefused extends LocationError {
  readonly refusal: CheckInChatRefusal;

  constructor(refusal: CheckInChatRefusal) {
    super(
      refusal === "switched-off"
        ? "The family chat is switched off, so the check-in can't be posted there."
        : "You can't post in the family chat, so the check-in can't be posted there.",
    );
    this.refusal = refusal;
  }
}
