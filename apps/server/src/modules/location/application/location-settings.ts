import { LocationAdminOnly } from "../domain/errors.ts";
import { hostedMaps, type HostedMap } from "../domain/hosted-maps.ts";
import type { MapArea } from "../domain/map-area.ts";
import type { LocationChanges } from "../ports/location-changes.ts";
import type { InstalledMapFile, MapFileShelf } from "../ports/map-file.ts";
import type { Families, LocationSettingsRepository } from "../ports/position-repository.ts";
import type { MapDownloads, MapDownloadState, MapSize } from "./map-downloads.ts";

/** An admin of the family, or anyone else, who is refused. */
export interface SettingsCaller {
  readonly familyId: string;
  readonly isAdmin: boolean;
}

/** The family's Location settings, an admin's (docs/location/api.md#routes). */
export interface FamilyLocationSettings {
  readonly historyDays: number;
  /** Null until one is downloaded. */
  readonly mapFile: InstalledMapFile | null;
  readonly hostedMap: HostedMap;
  readonly download: MapDownloadState | null;
}

export interface LocationSettingsDependencies {
  readonly settings: LocationSettingsRepository;
  readonly families: Pick<Families, "ids">;
  readonly files: Pick<MapFileShelf, "current">;
  readonly downloads: Pick<MapDownloads, "state" | "measure" | "start">;
  readonly changes: Pick<LocationChanges, "mapChanged">;
}

/**
 * The family's Location settings and the map download, admins only
 * (docs/location/maps.md#the-map-file, #a-hosted-map): the history kept, the map file, a hosted
 * map, and the download's progress. It also answers the hosted map's origins, which the web's
 * Content Security Policy adds while one is set.
 */
export class LocationSettings {
  readonly #dependencies: LocationSettingsDependencies;
  /** Asked for every answer the server sends, so kept until an admin changes the hosted map. */
  #origins: readonly string[] | undefined;

  constructor(dependencies: LocationSettingsDependencies) {
    this.#dependencies = dependencies;
  }

  read(caller: SettingsCaller): FamilyLocationSettings {
    assertAdmin(caller);
    const { settings, files, downloads } = this.#dependencies;
    return {
      historyDays: settings.historyDays(caller.familyId),
      mapFile: files.current() ?? null,
      hostedMap: settings.hostedMap(caller.familyId),
      download: downloads.state(),
    };
  }

  /**
   * Sets the history kept and the hosted map; the web's next page load has the new policy. A changed
   * hosted map tells everyone with view, whose apps draw the map again.
   */
  change(
    caller: SettingsCaller,
    change: { readonly historyDays: number; readonly hostedMap: HostedMap },
  ): FamilyLocationSettings {
    assertAdmin(caller);
    const { settings, changes } = this.#dependencies;
    const before = settings.hostedMap(caller.familyId);
    settings.change(caller.familyId, change);
    this.forgetHostedMap();
    if (!sameHostedMap(before, settings.hostedMap(caller.familyId))) changes.mapChanged();
    return this.read(caller);
  }

  /** Reads the hosted map again on the next ask, as its setting changed outside {@link change}. */
  forgetHostedMap(): void {
    this.#origins = undefined;
  }

  /** The size of the area's map file, before downloading it. */
  async measure(caller: SettingsCaller, area: MapArea): Promise<MapSize> {
    assertAdmin(caller);
    return this.#dependencies.downloads.measure(area);
  }

  /** Starts the area's download; its progress shows in {@link read}'s `download`. */
  async download(caller: SettingsCaller, area: MapArea): Promise<void> {
    assertAdmin(caller);
    await this.#dependencies.downloads.start(area);
  }

  /**
   * The origins the hosted map loads its style, tiles, fonts and sprites from; none for the map
   * file, which loads from the instance alone.
   */
  hostedMapOrigins(): readonly string[] {
    if (this.#origins === undefined) {
      const { settings, families } = this.#dependencies;
      const origins = new Set<string>();
      for (const familyId of families.ids()) {
        const provider = settings.hostedMap(familyId).provider;
        const providerOrigins = provider === null ? [] : hostedMaps[provider].origins;
        for (const origin of providerOrigins) origins.add(origin);
      }
      this.#origins = [...origins];
    }
    return this.#origins;
  }
}

function sameHostedMap(a: HostedMap, b: HostedMap): boolean {
  return (
    a.provider === b.provider &&
    a.apiKey === b.apiKey &&
    a.googleMapsInPlayApp === b.googleMapsInPlayApp
  );
}

function assertAdmin(caller: SettingsCaller): void {
  if (!caller.isAdmin) throw new LocationAdminOnly();
}
