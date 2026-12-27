/** The connections, such as Home Assistant, that may know who is home. */
export interface Connections {
  thatMayKnowWhoIsHome(): readonly NamedConnection[];
}

export interface NamedConnection {
  readonly id: string;
  readonly name: string;
}
