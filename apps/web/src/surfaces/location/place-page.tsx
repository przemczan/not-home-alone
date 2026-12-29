import {
  LOCATION_MODULE_KEY,
  problemTypes,
  type Member,
  type Place,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Dialog,
  ErrorState,
  Icon,
  LoadingState,
  useToast,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useDeleteLocationPlace,
  useLocationMembers,
  useLocationPlaces,
  useLocationSharing,
} from "../../api/location.ts";
import { useMembers } from "../../api/members.ts";
import { useSession } from "../../api/session.ts";
import { problemTypeOf } from "../../shell/errors.ts";
import { useItemActions } from "../../shell/item-actions/use-item-actions.tsx";
import { memberName } from "../../shell/member-name.ts";
import { RouterIconButtonLink } from "../../shell/router-button-link.tsx";
import { FamilyMap } from "./family-map.tsx";
import { useLocationPeople } from "./location-people.ts";
import { useMarkers } from "./map-page.tsx";
import { circleSpots } from "./map-view.ts";
import { editPlaceHref, placesPath } from "./paths.ts";
import { PlaceAlerts, type AlertPerson } from "./place-alerts.tsx";
import { GonePlace } from "./place-form-page.tsx";
import { MayKnowBadge, PlacePaneHeading, PlacesLayout, PlacesNotLoaded } from "./places-page.tsx";
import { mapPlacesOf, useCanEditLocation, useMayDeletePlace, useRadiusText } from "./places.ts";
import { useNameList } from "./sharing-time.ts";
import { useClock } from "./use-clock.ts";

/**
 * Whom the caller may be told about: the other members with Location access, each with whether
 * they share with the caller now. `people` is undefined until the lists are in.
 */
function useAlertPeople() {
  const { t } = useTranslation("location");
  const session = useSession();
  const members = useMembers();
  const sharing = useLocationSharing();
  const location = useLocationMembers();
  const viewerId = session.data?.signedIn === true ? session.data.member.id : undefined;
  const status = {
    error: members.error ?? sharing.error ?? location.error,
    retry: () => {
      void members.refetch();
      void sharing.refetch();
      void location.refetch();
    },
    retrying: members.isFetching || sharing.isFetching || location.isFetching,
  };
  if (
    members.data === undefined ||
    sharing.data === undefined ||
    location.data === undefined ||
    viewerId === undefined
  ) {
    return { people: undefined, ...status };
  }
  const withAccess = new Set(sharing.data.membersWithAccess);
  // A Child whose location is off still shares: the alerts follow sharing, not the phone.
  const sharingNow = new Set(
    location.data.members
      .filter((entry) => entry.state === "sharing" || entry.state === "location-off")
      .map((entry) => entry.memberId),
  );
  const people: readonly AlertPerson[] = members.data.members
    .filter(
      (member: Member) =>
        member.id !== viewerId && member.state !== "removed" && withAccess.has(member.id),
    )
    .map((member) => ({
      member,
      name: memberName(member, t),
      sharesNow: sharingNow.has(member.id),
    }));
  return { people, ...status };
}

/** "150 m · Added by Tomek · Ola is here now". */
function PlaceLine({ place }: { readonly place: Place }) {
  const { t } = useTranslation("location");
  const radiusText = useRadiusText();
  const nameList = useNameList();
  const members = useMembers();
  const { people } = useLocationPeople();
  const creator = members.data?.members.find((member) => member.id === place.createdBy);
  const here = (people?.sharing ?? [])
    .filter(({ location }) => {
      const placeName = location.latest?.placeName;
      return (
        location.state === "sharing" &&
        placeName?.kind === "place" &&
        placeName.placeId === place.id
      );
    })
    .map((person) => person.name);
  const parts = [
    radiusText(place.radiusM),
    ...(members.data === undefined
      ? []
      : [
          creator === undefined || creator.state === "removed"
            ? t("places.place.addedByRemoved")
            : t("places.place.addedBy", { name: creator.displayName }),
        ]),
    ...(here.length === 0
      ? []
      : [t("places.place.hereNow", { names: nameList(here), count: here.length })]),
  ];
  return <p className="m-0 px-4 pb-4 type-body-sm text-muted-foreground">{parts.join(" · ")}</p>;
}

/** The words for a delete that failed. */
function useDeleteErrorText(): (error: unknown) => string {
  const { t } = useTranslation("location");
  return (error) =>
    problemTypeOf(error) === problemTypes.forbidden
      ? t("places.delete.forbidden")
      : t("places.delete.failed");
}

/** "Delete School?": asks first, as everyone's alerts for the place go with it (4.4). */
function DeletePlace({ place }: { readonly place: Place }) {
  const { t } = useTranslation("location");
  const toast = useToast();
  const navigate = useNavigate();
  const remove = useDeleteLocationPlace(place.id);
  const errorText = useDeleteErrorText();
  const [open, setOpen] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);

  function close() {
    setOpen(false);
  }

  // Awaited rather than an `onSuccess` of `mutate`: the place leaving the list unmounts this
  // dialog, and a `mutate` callback of an unmounted component is dropped.
  async function confirm() {
    try {
      await remove.mutateAsync();
    } catch {
      return; // Said in the dialog, from `remove.error`.
    }
    close();
    toast.show({ tone: "success", title: t("places.delete.deleted", { name: place.name }) });
    void navigate({ href: placesPath });
  }

  return (
    <>
      <Button
        variant="danger-ghost"
        iconLeft={<Icon name="trash-2" size={16} />}
        onClick={() => {
          remove.reset();
          setOpen(true);
        }}
      >
        {t("places.delete.action")}
      </Button>
      <Dialog
        open={open}
        tone="danger"
        title={t("places.delete.title", { name: place.name })}
        description={t("places.delete.body", { name: place.name })}
        closeLabel={t("places.delete.cancel")}
        initialFocus={cancel}
        onClose={close}
        actions={
          <>
            <Button ref={cancel} variant="secondary" onClick={close}>
              {t("places.delete.cancel")}
            </Button>
            <Button variant="danger" loading={remove.isPending} onClick={() => void confirm()}>
              {t("places.delete.confirm")}
            </Button>
          </>
        }
      >
        {remove.error === null ? null : <Alert tone="danger">{errorText(remove.error)}</Alert>}
      </Dialog>
    </>
  );
}

/**
 * The pane of a place: its line, the caller's alerts and, at its foot, the actions other modules
 * offer on it, such as Send to chat (docs/modules/decisions/0018-item-actions-through-the-
 * shell.md), each an outline button as the design has it, and Delete for whoever may.
 */
function PlacePane({ place }: { readonly place: Place }) {
  const { t } = useTranslation("location");
  const canEdit = useCanEditLocation();
  const mayDelete = useMayDeletePlace(place);
  const { people, error, retry, retrying } = useAlertPeople();
  // A place is the family's, never private to anyone.
  const itemActions = useItemActions({
    link: { module: LOCATION_MODULE_KEY, itemId: place.id },
    title: place.name,
    private: false,
  });
  const deletes = canEdit && mayDelete;
  const headingId = "location-place";
  return (
    <section aria-labelledby={headingId} className="flex flex-1 flex-col">
      <PlacePaneHeading
        id={headingId}
        title={place.name}
        back={
          <RouterIconButtonLink
            to={placesPath}
            label={t("places.place.back")}
            icon={<Icon name="arrow-left" size={20} />}
          />
        }
        after={
          canEdit ? (
            <RouterIconButtonLink
              to={placesPath}
              href={editPlaceHref(place.id)}
              label={t("places.place.edit")}
              icon={<Icon name="pencil" size={20} />}
            />
          ) : undefined
        }
      />
      {place.connectionsMayKnow === true ? (
        <div className="flex px-4 pb-2">
          <MayKnowBadge />
        </div>
      ) : null}
      <PlaceLine place={place} />
      {people !== undefined ? (
        <PlaceAlerts place={place} people={people} />
      ) : error === null ? (
        <LoadingState label={t("places.loading")} className="p-4" />
      ) : (
        <div className="px-4 pb-4">
          <ErrorState
            title={t("places.alerts.loadFailed")}
            onRetry={retry}
            retryLabel={t("places.retry")}
            retrying={retrying}
          />
        </div>
      )}
      {deletes || itemActions.menuItems.length > 0 ? (
        <div className="mt-auto flex flex-wrap gap-2 border-0 border-t border-solid border-border p-4">
          {itemActions.menuItems.map((action, index) => (
            <Button
              // The offered actions keep their order; none is added or taken away while shown.
              key={index}
              variant="secondary"
              className="flex-1"
              {...(action.icon === undefined ? {} : { iconLeft: action.icon })}
              disabled={action.disabled === true}
              onClick={() => {
                action.onSelect?.();
              }}
            >
              {action.label}
            </Button>
          ))}
          {deletes ? <DeletePlace place={place} /> : null}
        </div>
      ) : null}
      {itemActions.dialog}
    </section>
  );
}

/**
 * A place and the caller's alerts (4.3), beside the map centred on its circle: what search
 * results, the place's links and the arrive and leave notifications open.
 */
export function PlacePage({ placeId }: { readonly placeId: string }) {
  const now = useClock();
  const places = useLocationPlaces();
  const { people } = useLocationPeople();
  const markers = useMarkers(people?.sharing ?? [], now, () => false);
  const place = places.data?.places.find((each) => each.id === placeId);
  const mapPlaces = useMemo(
    () => (places.data === undefined ? undefined : mapPlacesOf(places.data.places, placeId)),
    [places.data, placeId],
  );

  if (places.data === undefined) {
    return <PlacesLayout pane={<PlacesNotLoaded places={places} />} map={null} />;
  }
  if (place === undefined) return <GonePlace />;
  return (
    <PlacesLayout
      pane={<PlacePane place={place} />}
      map={
        <FamilyMap
          markers={markers}
          places={mapPlaces}
          frameSpots={circleSpots(place)}
          frameKey={place.id}
        />
      }
    />
  );
}
