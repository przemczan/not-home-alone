import {
  PLACE_ICON_DEFAULT,
  PLACE_NAME_MAX_LENGTH,
  PLACE_RADIUS_DEFAULT_M,
  PLACE_RADIUS_MAX_M,
  PLACE_RADIUS_MIN_M,
  placeIcons,
  type ChangePlace,
  type Place,
  type PlaceIcon,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  EmptyState,
  Icon,
  Input,
  RadioGroup,
  Switch,
  useToast,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useId, useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  useAddLocationPlace,
  useChangeLocationPlace,
  useLocationPlaces,
  useTickLocationPlace,
} from "../../api/location.ts";
import { ChoiceNote } from "../../shell/connections/connections-told.tsx";
import { RouterButtonLink, RouterIconButtonLink } from "../../shell/router-button-link.tsx";
import { FamilyMap } from "./family-map.tsx";
import { isOnMap, useLocationPeople } from "./location-people.ts";
import { circleSpots, type MapCentre, type MapSpot } from "./map-view.ts";
import { PlaceGlyph } from "./place-icons.tsx";
import { placeHref, placesPath } from "./paths.ts";
import { PlacePaneHeading, PlacesLayout, PlacesNotLoaded } from "./places-page.tsx";
import {
  mapPlacesOf,
  placesSpots,
  useCanEditLocation,
  useMayTickPlaces,
  useRadiusText,
} from "./places.ts";

/** The slider's step, in metres. */
const RADIUS_STEP_M = 10;

/** A pin's degrees to a few centimetres, rather than the map's full float. */
function rounded(degrees: number): number {
  return Math.round(degrees * 1e6) / 1e6;
}

/**
 * How far, in degrees, the map's middle may sit from a place's pin and still be its pin: about a
 * metre, as the map framing a place reports a middle a hair off it.
 */
const PIN_TOLERANCE_DEGREES = 1e-5;

/** Whether the pin sits somewhere else than it was, by more than the map's own rounding. */
function isMoved(from: MapCentre, to: MapCentre): boolean {
  return (
    Math.abs(to.latitude - from.latitude) > PIN_TOLERANCE_DEGREES ||
    Math.abs(to.longitude - from.longitude) > PIN_TOLERANCE_DEGREES
  );
}

/** What a saved place's form sends: its name, its pin and its radius. */
interface PlaceDraft {
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly radiusM: number;
  readonly icon: PlaceIcon;
}

/**
 * What the form changed of the place as it was loaded, none when nothing: a rename leaves alone a
 * pin or radius someone else changed meanwhile.
 */
function changesOf(place: Place, draft: PlaceDraft): ChangePlace | undefined {
  const changes: ChangePlace = {
    ...(draft.name === place.name ? {} : { name: draft.name }),
    ...(isMoved(place, draft) ? { latitude: draft.latitude, longitude: draft.longitude } : {}),
    ...(draft.radiusM === place.radiusM ? {} : { radiusM: draft.radiusM }),
    ...(draft.icon === place.icon ? {} : { icon: draft.icon }),
  };
  return Object.keys(changes).length === 0 ? undefined : changes;
}

/** The pin in the map's middle, its point on the spot, which the map moves under. */
function DropPin() {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-full text-primary"
    >
      <Icon name="map-pin" size={20} className="size-9" />
    </span>
  );
}

/**
 * "Connections may know about this place", for a Parent, ticked on Save, with what saving tells the
 * members who let connections know (docs/integrations/decisions/0008-places-for-connections.md).
 */
function ConnectionsTick({
  wasTicked,
  ticked,
  moved,
  resized,
  onChange,
}: {
  readonly wasTicked: boolean;
  readonly ticked: boolean;
  readonly moved: boolean;
  readonly resized: boolean;
  readonly onChange: (ticked: boolean) => void;
}) {
  const { t } = useTranslation("location");
  let note: string | undefined;
  if (ticked && !wasTicked) note = t("places.connections.ticking");
  else if (!ticked && wasTicked) note = t("places.connections.unticking");
  else if (ticked && moved) note = t("places.connections.moved");
  else if (ticked && resized) note = t("places.connections.resized");
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Switch
        label={t("places.connections.switch")}
        description={t("places.connections.description")}
        checked={ticked}
        onChange={onChange}
      />
      {note === undefined ? null : <ChoiceNote icon="info">{note}</ChoiceNote>}
    </div>
  );
}

/**
 * Adding or changing a place (4.2, 4.4): its name and radius beside the map, whose middle is the
 * pin; the circle of the radius follows the map and the slider.
 */
function PlaceForm({
  title,
  backHref,
  backLabel,
  initial,
  others,
  frameSpots,
  saveLabel,
  saving,
  error,
  tickError = null,
  onSave,
}: {
  readonly title: string;
  readonly backHref: string;
  readonly backLabel: string;
  /** A place being changed starts with its own pin, so a rename needs no map. */
  readonly initial: {
    readonly name: string;
    readonly radiusM: number;
    readonly icon: PlaceIcon;
    readonly ticked: boolean;
    readonly pin?: MapCentre;
  };
  /** The family's other places, faint on the map. */
  readonly others: readonly Place[];
  readonly frameSpots: readonly MapSpot[] | undefined;
  readonly saveLabel: string;
  readonly saving: boolean;
  readonly error: unknown;
  /** Why the tick for connections couldn't be saved. */
  readonly tickError?: unknown;
  /** `ticked` is undefined while the Parent leaves the tick as it is. */
  readonly onSave: (draft: PlaceDraft, ticked: boolean | undefined) => void;
}) {
  const { t } = useTranslation("location");
  const radiusText = useRadiusText();
  const [name, setName] = useState(initial.name);
  const [radiusM, setRadiusM] = useState(initial.radiusM);
  const [icon, setIcon] = useState(initial.icon);
  const mayTick = useMayTickPlaces();
  // Undefined until switched, so a tick another Parent changes meanwhile isn't changed back.
  const [ticked, setTicked] = useState<boolean>();
  const [mapCentre, setMapCentre] = useState<MapCentre>();
  const centre = mapCentre ?? initial.pin;
  const [nameMissing, setNameMissing] = useState(false);
  const headingId = "location-place-form";
  const radiusId = useId();
  const mapPlaces = useMemo(
    () => [
      ...mapPlacesOf(others),
      ...(centre === undefined ? [] : [{ id: "pin", ...centre, radiusM, icon, emphasised: true }]),
    ],
    [others, centre, radiusM, icon],
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim() === "") {
      setNameMissing(true);
      return;
    }
    if (centre === undefined) return;
    onSave(
      {
        name: name.trim(),
        latitude: rounded(centre.latitude),
        longitude: rounded(centre.longitude),
        radiusM,
        icon,
      },
      ticked === initial.ticked ? undefined : ticked,
    );
  }

  return (
    <PlacesLayout
      pane={
        <form
          aria-labelledby={headingId}
          noValidate
          onSubmit={submit}
          className="flex flex-1 flex-col"
        >
          <PlacePaneHeading
            id={headingId}
            title={title}
            back={
              <RouterIconButtonLink
                to={placesPath}
                href={backHref}
                label={backLabel}
                icon={<Icon name="arrow-left" size={20} />}
              />
            }
          />
          <div className="flex flex-col gap-4 px-4 pb-4">
            <Input
              label={t("places.form.name")}
              value={name}
              maxLength={PLACE_NAME_MAX_LENGTH}
              required
              error={nameMissing && name.trim() === "" ? t("places.form.nameRequired") : undefined}
              onChange={(event) => {
                setName(event.target.value);
              }}
            />
            <div className="flex flex-col gap-1.5">
              <label htmlFor={radiusId} className="type-label text-foreground">
                {t("places.form.radius")}{" "}
                <span className="font-normal text-muted-foreground">· {radiusText(radiusM)}</span>
              </label>
              <input
                id={radiusId}
                type="range"
                min={PLACE_RADIUS_MIN_M}
                max={PLACE_RADIUS_MAX_M}
                step={RADIUS_STEP_M}
                value={radiusM}
                aria-valuetext={radiusText(radiusM)}
                className="m-0 w-full accent-primary"
                onChange={(event) => {
                  setRadiusM(Number(event.target.value));
                }}
              />
              <span className="flex justify-between type-caption text-subtle-foreground">
                <span>{radiusText(PLACE_RADIUS_MIN_M)}</span>
                <span>{radiusText(PLACE_RADIUS_MAX_M)}</span>
              </span>
            </div>
            <RadioGroup
              label={t("places.form.icon")}
              variant="card"
              value={icon}
              options={placeIcons.map((key) => {
                return {
                  value: key,
                  label: t(`places.icons.${key}`),
                  icon: <PlaceGlyph icon={key} size={20} />,
                };
              })}
              onChange={(value) => {
                setIcon(placeIcons.find((key) => key === value) ?? PLACE_ICON_DEFAULT);
              }}
            />
            <p className="m-0 type-body-sm text-muted-foreground">{t("places.form.pinHint")}</p>
            {mayTick ? (
              <ConnectionsTick
                wasTicked={initial.ticked}
                ticked={ticked ?? initial.ticked}
                moved={
                  initial.pin !== undefined && centre !== undefined && isMoved(initial.pin, centre)
                }
                resized={radiusM !== initial.radiusM}
                onChange={setTicked}
              />
            ) : null}
            {tickError !== null && (
              <Alert tone="danger">{t("places.connections.saveFailed")}</Alert>
            )}
            {error !== null && <Alert tone="danger">{t("places.form.saveFailed")}</Alert>}
          </div>
          <div className="sticky bottom-0 mt-auto flex gap-2 border-0 border-t border-solid border-border bg-card p-4">
            <RouterButtonLink to={placesPath} href={backHref} variant="secondary">
              {t("places.form.cancel")}
            </RouterButtonLink>
            <Button
              type="submit"
              className="flex-1"
              loading={saving}
              disabled={centre === undefined}
            >
              {saveLabel}
            </Button>
          </div>
        </form>
      }
      map={
        <>
          <FamilyMap
            markers={[]}
            places={mapPlaces}
            frameSpots={frameSpots}
            onCentreChange={setMapCentre}
          />
          {mapCentre !== undefined && <DropPin />}
        </>
      }
    />
  );
}

/** A place's form for a member with view on Location only: said so, with the way back. */
function NoEditPlace({ title }: { readonly title: string }) {
  const { t } = useTranslation("location");
  const headingId = "location-place-form";
  return (
    <PlacesLayout
      pane={
        <section aria-labelledby={headingId}>
          <PlacePaneHeading
            id={headingId}
            title={title}
            back={
              <RouterIconButtonLink
                to={placesPath}
                label={t("places.place.back")}
                icon={<Icon name="arrow-left" size={20} />}
              />
            }
          />
          <div className="px-4 pb-4">
            <Alert tone="danger">{t("errors.modulePermissionTooLow", { ns: "common" })}</Alert>
          </div>
        </section>
      }
      map={null}
      mapOnPhone={false}
    />
  );
}

/**
 * Adding a place by its pin (4.2). The map starts where the family map would, on those sharing
 * with the caller, else on the family's places, else on the whole map.
 */
export function NewPlacePage() {
  const { t } = useTranslation("location");
  const canEdit = useCanEditLocation();
  return canEdit ? <NewPlaceForm /> : <NoEditPlace title={t("places.form.newTitle")} />;
}

function NewPlaceForm() {
  const { t } = useTranslation("location");
  const navigate = useNavigate();
  const loaded = useLocationPlaces().data?.places;
  const places = useMemo(() => loaded ?? [], [loaded]);
  const { people } = useLocationPeople();
  const add = useAddLocationPlace();
  const tick = useTickLocationPlace();
  const toast = useToast();

  const members = (people?.sharing ?? []).filter(isOnMap).flatMap((person): MapSpot[] => {
    const latest = person.location.latest;
    return latest === undefined ? [] : [[latest.longitude, latest.latitude]];
  });
  const frameSpots = members.length > 0 ? members : placesSpots(places);

  async function save(draft: PlaceDraft, ticked: boolean | undefined) {
    let place: Place;
    try {
      place = await add.mutateAsync(draft);
    } catch {
      return; // Said in the form, from `add.error`.
    }
    if (ticked === true) {
      try {
        await tick.mutateAsync({ placeId: place.id, ticked });
      } catch {
        // The place is added, so saving the form again would add a second one.
        toast.show({ tone: "danger", title: t("places.connections.addedNotTicked") });
      }
    }
    void navigate({ href: placeHref(place.id) });
  }

  return (
    <PlaceForm
      title={t("places.form.newTitle")}
      backHref={placesPath}
      backLabel={t("places.place.back")}
      initial={{
        name: "",
        radiusM: PLACE_RADIUS_DEFAULT_M,
        icon: PLACE_ICON_DEFAULT,
        ticked: false,
      }}
      others={places}
      frameSpots={frameSpots.length > 0 ? frameSpots : undefined}
      saveLabel={t("places.form.save")}
      saving={add.isPending || tick.isPending}
      error={add.error}
      onSave={(draft, ticked) => void save(draft, ticked)}
    />
  );
}

/** Changing a place's name, pin or radius (4.4), its form filled in as it is. */
export function EditPlacePage({ placeId }: { readonly placeId: string }) {
  const { t } = useTranslation("location");
  const canEdit = useCanEditLocation();
  return canEdit ? (
    <EditPlaceForm placeId={placeId} />
  ) : (
    <NoEditPlace title={t("places.form.editTitle")} />
  );
}

function EditPlaceForm({ placeId }: { readonly placeId: string }) {
  const { t } = useTranslation("location");
  const navigate = useNavigate();
  const places = useLocationPlaces();
  const change = useChangeLocationPlace(placeId);
  const tick = useTickLocationPlace();
  const place = places.data?.places.find((each) => each.id === placeId);
  const others = useMemo(
    () => places.data?.places.filter((other) => other.id !== placeId) ?? [],
    [places.data, placeId],
  );

  if (places.data === undefined) {
    return <PlacesLayout pane={<PlacesNotLoaded places={places} />} map={null} />;
  }
  if (place === undefined) return <GonePlace />;

  async function save(current: Place, draft: PlaceDraft, ticked: boolean | undefined) {
    change.reset();
    tick.reset();
    const changes = changesOf(current, draft);
    try {
      // Unticked first and ticked last, so members aren't also told that the place moved.
      if (ticked === false) await tick.mutateAsync({ placeId, ticked });
      if (changes !== undefined) await change.mutateAsync(changes);
      if (ticked === true) await tick.mutateAsync({ placeId, ticked });
    } catch {
      return; // Said in the form; what was saved isn't sent again.
    }
    void navigate({ href: placeHref(placeId) });
  }

  return (
    <PlaceForm
      title={t("places.form.editTitle")}
      backHref={placeHref(place.id)}
      backLabel={place.name}
      initial={{
        name: place.name,
        radiusM: place.radiusM,
        icon: place.icon,
        ticked: place.connectionsMayKnow === true,
        pin: { latitude: place.latitude, longitude: place.longitude },
      }}
      others={others}
      frameSpots={circleSpots(place)}
      saveLabel={t("places.form.saveChanges")}
      saving={change.isPending || tick.isPending}
      error={change.error}
      tickError={tick.error}
      onSave={(draft, ticked) => void save(place, draft, ticked)}
    />
  );
}

/** A place deleted meanwhile, or a wrong link: said so, with the way back to the places. */
export function GonePlace() {
  const { t } = useTranslation("location");
  return (
    <PlacesLayout
      pane={
        <EmptyState
          icon="map-pin-off"
          title={
            <span role="heading" aria-level={2}>
              {t("places.place.gone.title")}
            </span>
          }
          description={t("places.place.gone.body")}
          action={
            <RouterButtonLink to={placesPath} variant="secondary">
              {t("places.place.back")}
            </RouterButtonLink>
          }
        />
      }
      map={null}
      mapOnPhone={false}
    />
  );
}
