import {
  LOCATION_MODULE_KEY,
  permissions,
  type Member,
  type MemberModulePermission,
  type Permission,
  type SignedInMember,
} from "@nothomealone/contracts";
import {
  Alert,
  Badge,
  Button,
  Icon,
  SegmentedControl,
  useToast,
} from "@nothomealone/design-system";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  useMemberPermissions,
  useSetMemberPermissions,
  type PermissionChanges,
} from "../../api/member-permissions.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { useModuleOn } from "../../shell/use-module-on.ts";
import { LocationControl } from "./location-control.tsx";
import { actionError, MemberCard } from "./member-section-parts.tsx";
import type { MemberSectionProps } from "./member-sections.tsx";

function isPermission(value: string): value is Permission {
  return (permissions as readonly string[]).includes(value);
}

/**
 * The member's permission on each module: edit, view or none, starting from their role's default.
 * The viewer changes any of them, then saves the changed ones at once.
 */
export function PermissionsSection({ viewer, member, surfaces }: MemberSectionProps) {
  const { t } = useTranslation("accounts");
  const loaded = useMemberPermissions(member.id);
  return (
    <MemberCard
      title={t("member.permissions.title")}
      subtitle={t("member.permissions.intro", { displayName: member.displayName })}
    >
      {loaded.isPending ? (
        <p role="status" className="m-0 px-4 py-4 type-body-sm text-muted-foreground">
          {t("member.permissions.loading")}
        </p>
      ) : null}
      {loaded.isError ? (
        <div className="px-4 py-4">
          <Alert tone="danger">{t("member.permissions.loadFailed")}</Alert>
        </div>
      ) : null}
      {loaded.isSuccess ? (
        <PermissionsForm
          viewer={viewer}
          member={member}
          modules={loaded.data.permissions}
          surfaces={surfaces}
        />
      ) : null}
    </MemberCard>
  );
}

function PermissionsForm({
  viewer,
  member,
  modules,
  surfaces,
}: {
  readonly viewer: SignedInMember;
  readonly member: Member;
  readonly modules: readonly MemberModulePermission[];
  readonly surfaces: readonly WebSurface[];
}) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const setPermissions = useSetMemberPermissions(member.id);
  // A Parent decides whether a Child decides about their own location, while Location is theirs to use.
  const locationOn = useModuleOn(LOCATION_MODULE_KEY);
  const locationControl =
    locationOn && viewer.role === "parent" && member.role === "child" ? (
      <LocationControl viewer={viewer} child={member} />
    ) : null;
  // What the viewer picked, by module; a module left out shows what the server has.
  const [draft, setDraft] = useState<PermissionChanges>({});

  function nameOf(key: string): string {
    const surface = surfaces.find((candidate) => candidate.key === key);
    return surface === undefined ? key : t(surface.navLabelKey);
  }

  const changes: PermissionChanges = Object.fromEntries(
    modules.flatMap((module) => {
      const picked = draft[module.key];
      return picked === undefined || picked === module.permission ? [] : [[module.key, picked]];
    }),
  );
  const changeCount = Object.keys(changes).length;
  const changed = changeCount > 0;

  function pick(key: string, permission: Permission) {
    setPermissions.reset();
    setDraft((current) => ({ ...current, [key]: permission }));
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!changed) return;
    setPermissions.mutate(changes, {
      onSuccess: () => {
        setDraft({});
        toast.show({ tone: "success", title: t("member.permissions.saved") });
      },
    });
  }

  if (modules.length === 0) {
    return (
      <p className="m-0 px-4 py-4 type-body text-muted-foreground">
        {t("member.permissions.noModules")}
      </p>
    );
  }

  const error = actionError(setPermissions.error, t);
  return (
    <form noValidate onSubmit={save} className="flex min-w-0 flex-col">
      {modules.map((module) => (
        <ModulePermission
          key={module.key}
          name={nameOf(module.key)}
          value={draft[module.key] ?? module.permission}
          roleDefault={module.roleDefault}
          onPick={(permission) => {
            pick(module.key, permission);
          }}
        >
          {module.key === LOCATION_MODULE_KEY ? locationControl : null}
        </ModulePermission>
      ))}
      <div className="flex min-w-0 flex-col gap-3 bg-muted px-4 py-3">
        {error === undefined ? null : <Alert tone="danger">{error}</Alert>}
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          <p role="status" className="m-0 type-body-sm text-muted-foreground">
            {changed ? t("member.permissions.unsaved", { count: changeCount }) : null}
          </p>
          <Button type="submit" disabled={!changed} loading={setPermissions.isPending}>
            {t("member.permissions.save")}
          </Button>
        </div>
      </div>
    </form>
  );
}

/**
 * One module's row: its name, the edit / view / none choice, its role's default and the way back to
 * it, then any of the module's own settings for the member.
 */
function ModulePermission({
  name,
  value,
  roleDefault,
  onPick,
  children,
}: {
  readonly name: string;
  readonly value: Permission;
  readonly roleDefault: Permission;
  readonly onPick: (permission: Permission) => void;
  readonly children?: ReactNode;
}) {
  const { t } = useTranslation("accounts");
  const nameId = useId();
  const hintId = useId();
  const differs = value !== roleDefault;
  const row = useRef<HTMLDivElement>(null);
  // Reset to default goes once it is used, so the focus moves to the choice it reset.
  const focusChoice = useRef(false);
  useEffect(() => {
    if (!focusChoice.current) return;
    focusChoice.current = false;
    row.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus();
  });
  return (
    // A group named by the module, so its Reset to default says which module it resets.
    <div
      ref={row}
      role="group"
      aria-labelledby={nameId}
      className="flex min-w-0 flex-col gap-3 border-b border-solid border-border px-4 py-4"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <h3 id={nameId} className="m-0 min-w-0 break-words type-body font-semibold text-foreground">
          {name}
        </h3>
        {differs ? <Badge tone="info">{t("member.permissions.differs")}</Badge> : null}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <SegmentedControl
          aria-labelledby={nameId}
          aria-describedby={hintId}
          options={permissions.map((permission) => ({
            value: permission,
            label: t(`member.permissions.levels.${permission}`),
          }))}
          value={value}
          onChange={(picked) => {
            if (isPermission(picked)) onPick(picked);
          }}
        />
        {differs ? (
          <Button
            variant="ghost"
            iconLeft={<Icon name="undo-2" size={14} />}
            onClick={() => {
              focusChoice.current = true;
              onPick(roleDefault);
            }}
          >
            {t("member.permissions.reset")}
          </Button>
        ) : null}
      </div>
      <p id={hintId} className="m-0 type-body-sm text-muted-foreground">
        {t("member.permissions.roleDefault", {
          permission: t(`member.permissions.levels.${roleDefault}`),
        })}
      </p>
      {children}
    </div>
  );
}
