import { describe, expect, it } from "vitest";
import { InvalidPlaceAlerts } from "./errors.ts";
import {
  alertsToStore,
  changedPlace,
  mayDeletePlace,
  movesTheEdge,
  placesMatching,
  type StoredPlace,
} from "./places.ts";

const home: StoredPlace = {
  id: "home",
  name: "Home",
  latitude: 52.2297,
  longitude: 21.0122,
  radiusM: 150,
  icon: "home",
  createdBy: "kid",
  connectionsMayKnow: false,
};
const school: StoredPlace = { ...home, id: "school", name: "school", createdBy: "mum" };
const training: StoredPlace = { ...home, id: "training", name: "Training", createdBy: "mum" };

describe("mayDeletePlace", () => {
  it("lets the creator, a Parent or an admin delete a place, and no other Child", () => {
    expect(mayDeletePlace(home, { memberId: "kid", role: "child", isAdmin: false })).toBe(true);
    expect(mayDeletePlace(home, { memberId: "dad", role: "parent", isAdmin: false })).toBe(true);
    expect(mayDeletePlace(school, { memberId: "kid", role: "child", isAdmin: false })).toBe(false);
  });
});

describe("changedPlace", () => {
  it("sets only the fields given, and tells when the edge moved", () => {
    const renamed = changedPlace(home, { name: "Flat" });
    expect(renamed).toEqual({ ...home, name: "Flat" });
    expect(movesTheEdge(home, renamed)).toBe(false);
    expect(movesTheEdge(home, changedPlace(home, { radiusM: 300 }))).toBe(true);
    const iconChanged = changedPlace(home, { icon: "school" });
    expect(iconChanged).toEqual({ ...home, icon: "school" });
    expect(movesTheEdge(home, iconChanged)).toBe(false);
  });
});

describe("placesMatching", () => {
  it("finds places whose name holds the query, whatever the case, by name", () => {
    expect(placesMatching([training, home, school], "O").map((place) => place.id)).toEqual([
      "home",
      "school",
    ]);
    expect(placesMatching([home], "  ")).toEqual([]);
  });
});

describe("alertsToStore", () => {
  it("leaves out an alert with neither arrive nor leave on", () => {
    expect(
      alertsToStore([
        { placeId: "home", memberId: "kid", onArrive: true, onLeave: false },
        { placeId: "school", memberId: "kid", onArrive: false, onLeave: false },
      ]),
    ).toEqual([{ placeId: "home", memberId: "kid", onArrive: true, onLeave: false }]);
  });

  it("refuses a place and a person named twice", () => {
    expect(() =>
      alertsToStore([
        { placeId: "home", memberId: "kid", onArrive: true, onLeave: false },
        { placeId: "home", memberId: "kid", onArrive: false, onLeave: false },
      ]),
    ).toThrow(InvalidPlaceAlerts);
  });
});
