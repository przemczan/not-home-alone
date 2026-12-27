import type {
  FoundItem,
  LinkedItem,
  LinkTargetContext,
  ModuleLinkTarget,
  ModuleSearch,
  SearchContext,
} from "../../../platform/modules/index.ts";
import { placePath, placesMatching, placeTitle, type StoredPlace } from "../domain/places.ts";
import type { PlaceRepository } from "../ports/place-repository.ts";

/**
 * How links to places resolve (docs/modules/decisions/0017-links-as-built.md, location 0009): a
 * place answers to every member who may see the module, titled with its name and opening the map
 * at it. Only places are link targets: a member's position never is.
 */
export class PlacesLinkTarget implements ModuleLinkTarget {
  readonly #places: PlaceRepository;

  constructor(places: PlaceRepository) {
    this.#places = places;
  }

  resolve({ familyId, itemId }: LinkTargetContext): LinkedItem | undefined {
    const place = this.#places.find(familyId, itemId);
    return place === undefined ? undefined : linkedPlace(place);
  }
}

/** The family's places in the search across modules, by name (docs/location/places.md). */
export class PlacesSearch implements ModuleSearch {
  readonly #places: PlaceRepository;

  constructor(places: PlaceRepository) {
    this.#places = places;
  }

  find({ familyId, query, limit }: SearchContext): readonly FoundItem[] {
    return placesMatching(this.#places.list(familyId), query)
      .slice(0, limit)
      .map((place) => ({
        ...linkedPlace(place),
        kind: "place",
        itemId: place.id,
        text: "",
        writer: { kind: "member", memberId: place.createdBy },
      }));
  }
}

function linkedPlace(place: StoredPlace): LinkedItem {
  return { title: placeTitle(place), path: placePath(place.id) };
}
