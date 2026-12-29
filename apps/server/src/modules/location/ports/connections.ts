/** The connections, such as Home Assistant, that may know which places members are at. */
export interface Connections {
  thatMayKnowWhoIsHome(): readonly NamedConnection[];
}

export interface NamedConnection {
  readonly id: string;
  readonly name: string;
}
