import { LOCATION_MODULE_KEY } from "@nothomealone/contracts";
import { Button, Select } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useLocationPlaces } from "../../api/location.ts";
import type { PlacePickerProps } from "../../shell/surfaces.ts";

/** The option of no place picked. */
const NONE = "";

/**
 * The family's places as another module's form picks one, such as a Calendar event's place
 * (docs/modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md): a select of
 * the places by name, with None to clear it. The shell offers it while Location is open to the
 * member with view, so the form never imports Location. A place picked that is no longer listed
 * stays picked, said so, until another is.
 */
export function LocationPlacePicker({ value, onChange, id, disabled = false }: PlacePickerProps) {
  const { t } = useTranslation("location");
  const places = useLocationPlaces();
  const idProps = id === undefined ? {} : { id };

  if (places.isPending) {
    return <Select {...idProps} disabled placeholder={t("placePicker.loading")} options={[]} />;
  }
  if (places.isError) {
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Select
          {...idProps}
          className="min-w-0 flex-1"
          disabled
          placeholder={t("placePicker.loadFailed")}
          options={[]}
        />
        <Button
          variant="secondary"
          loading={places.isFetching}
          onClick={() => {
            void places.refetch();
          }}
        >
          {t("placePicker.retry")}
        </Button>
      </div>
    );
  }
  const listed = places.data.places;
  if (listed.length === 0 && value === null) {
    return <Select {...idProps} disabled placeholder={t("placePicker.empty")} options={[]} />;
  }
  const picked = value?.itemId ?? NONE;
  const unlisted =
    picked !== NONE && !listed.some((place) => place.id === picked)
      ? [{ value: picked, label: t("placePicker.unlisted") }]
      : [];
  return (
    <Select
      {...idProps}
      disabled={disabled}
      value={picked}
      options={[
        { value: NONE, label: t("placePicker.none") },
        ...unlisted,
        ...listed.map((place) => ({ value: place.id, label: place.name })),
      ]}
      onChange={(chosen) => {
        onChange(chosen === NONE ? null : { module: LOCATION_MODULE_KEY, itemId: chosen });
      }}
    />
  );
}
