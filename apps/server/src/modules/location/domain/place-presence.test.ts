import { describe, expect, it } from "vitest";
import type { Place } from "./place-names.ts";
import {
  PRESENCE_LEAVE_MARGIN_M,
  PRESENCE_MAX_ACCURACY_M,
  mayBeInside,
  presenceAfter,
  staysInside,
  type PresenceFix,
} from "./place-presence.ts";

const home: Place = {
  id: "home",
  name: "Home",
  latitude: 52.2297,
  longitude: 21.0122,
  radiusM: 150,
};
const school: Place = {
  id: "school",
  name: "School",
  latitude: 52.2397,
  longitude: 21.0122,
  radiusM: 300,
};
const places = [home, school];

/** About a metre of latitude, anywhere. */
const METRE_IN_DEGREES = 1 / 111_195;

/** A fix the distance north of home, accurate to 10 m unless given. */
function northOfHome(metres: number, accuracyM = 10): PresenceFix {
  return {
    latitude: home.latitude + metres * METRE_IN_DEGREES,
    longitude: home.longitude,
    accuracyM,
  };
}

describe("presenceAfter", () => {
  it("arrives at a place once a fix lies within its radius", () => {
    expect(presenceAfter(new Set(), northOfHome(140), places)).toEqual({
      inside: new Set(["home"]),
      arrived: [home],
      left: [],
    });
  });

  it("doesn't arrive just outside the radius", () => {
    expect(presenceAfter(new Set(), northOfHome(160), places)).toEqual({
      inside: new Set(),
      arrived: [],
      left: [],
    });
  });

  it("stays inside within the margin past the radius, and leaves only beyond it", () => {
    const edge = home.radiusM + PRESENCE_LEAVE_MARGIN_M;
    expect(presenceAfter(new Set(["home"]), northOfHome(edge - 5), places)).toEqual({
      inside: new Set(["home"]),
      arrived: [],
      left: [],
    });
    expect(presenceAfter(new Set(["home"]), northOfHome(edge + 5), places)).toEqual({
      inside: new Set(),
      arrived: [],
      left: [home],
    });
  });

  it("changes nothing on a fix less accurate than the limit", () => {
    const vague = northOfHome(5_000, PRESENCE_MAX_ACCURACY_M + 1);
    expect(presenceAfter(new Set(["home"]), vague, places)).toEqual({
      inside: new Set(["home"]),
      arrived: [],
      left: [],
    });
    expect(presenceAfter(new Set(), northOfHome(0, PRESENCE_MAX_ACCURACY_M + 1), places)).toEqual({
      inside: new Set(),
      arrived: [],
      left: [],
    });
  });

  it("counts a fix exactly at the accuracy limit", () => {
    expect(staysInside(false, northOfHome(0, PRESENCE_MAX_ACCURACY_M), home)).toBe(true);
  });

  it("leaves one place and arrives at another with the same fix", () => {
    const atSchool = northOfHome(1_100);
    expect(presenceAfter(new Set(["home"]), atSchool, places)).toEqual({
      inside: new Set(["school"]),
      arrived: [school],
      left: [home],
    });
  });

  it("drops a place that no longer exists without a leave", () => {
    expect(presenceAfter(new Set(["gone"]), northOfHome(5_000), places)).toEqual({
      inside: new Set(),
      arrived: [],
      left: [],
    });
  });
});

describe("mayBeInside", () => {
  it("doubts only a fix too inaccurate for the check whose circle reaches the place", () => {
    expect(mayBeInside(northOfHome(160, PRESENCE_MAX_ACCURACY_M), home)).toBe(false);
    expect(mayBeInside(northOfHome(2_100, 2_000), home)).toBe(true);
    expect(mayBeInside(northOfHome(2_200, 2_000), home)).toBe(false);
  });
});
