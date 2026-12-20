import { useEffect, useRef, useState } from "react";
import { Combobox, type ComboboxProps } from "../Combobox/index.ts";

/** A folder's subfolders, as a fetcher answers them. */
export interface FolderSuggestionList {
  /** The subfolders' names, not their paths. */
  folders: readonly string[];
  /** Whether the folder has more subfolders than `folders` holds. */
  truncated: boolean;
}

/**
 * Answers the subfolders of the folder `path` names: `path` is the text up to and including its last
 * `/`, with a `.` after it when the part being typed starts with one, so hidden folders are asked for
 * only then. For a folder whose answer was `truncated`, `path` holds the whole typed part, and only
 * the subfolders holding it are wanted. The signal aborts once the answer is no longer wanted.
 */
export type FolderSuggestionFetcher = (
  path: string,
  signal: AbortSignal,
) => Promise<FolderSuggestionList>;

/** The words the list shows, in the page's language. */
export interface FolderPathInputMessages {
  /** While the subfolders are on their way. */
  loading: string;
  /** When no subfolder matches what is typed, or there are none. */
  empty: string;
  /** Under the list when the folder has more subfolders than were answered. */
  truncated: string;
}

const englishMessages: FolderPathInputMessages = {
  loading: "Loading folders…",
  empty: "No matching folders",
  truncated: "More folders not shown. Type more of the name.",
};

export interface FolderPathInputProps extends Omit<
  ComboboxProps,
  | "value"
  | "onChange"
  | "options"
  | "onSelect"
  | "loading"
  | "loadingLabel"
  | "closeOnSelect"
  | "completeOnTab"
  | "emptyLabel"
  | "footer"
> {
  /** The path as typed. */
  value: string;
  /** Called with the new path on typing and on completing a folder. */
  onChange: (value: string) => void;
  /** Lists a folder's subfolders; see `FolderSuggestionFetcher`. */
  fetchSuggestions: FolderSuggestionFetcher;
  /** @defaultValue English words */
  messages?: FolderPathInputMessages;
  /**
   * How long typing must pause before a folder is listed, in milliseconds.
   * @defaultValue 150
   */
  debounceMs?: number;
}

/** What is being listed: the folder before the last `/`, and the name typed after it. */
function partsOf(value: string): { readonly folder: string; readonly typed: string } | null {
  const slash = value.lastIndexOf("/");
  if (slash < 0) return null;
  return { folder: value.slice(0, slash + 1), typed: value.slice(slash + 1) };
}

/**
 * The path to ask for: the folder up to its last `/`, with a `.` after it when the typed part
 * starts with one, or the whole text once the folder is known to have too many subfolders for one
 * answer.
 */
function listedPathOf(
  parts: { readonly folder: string; readonly typed: string },
  crowdedFolders: ReadonlySet<string>,
): string {
  if (parts.typed !== "" && crowdedFolders.has(parts.folder))
    return `${parts.folder}${parts.typed}`;
  return parts.typed.startsWith(".") ? `${parts.folder}.` : parts.folder;
}

/** The names holding what is typed, case-sensitive as paths are: those starting with it first. */
function matching(folders: readonly string[], typed: string): string[] {
  const starting = folders.filter((name) => name.startsWith(typed));
  const containing = folders.filter((name) => !name.startsWith(typed) && name.includes(typed));
  return [...starting, ...containing];
}

interface Listing extends FolderSuggestionList {
  /** The path it was asked for. */
  readonly path: string;
}

/**
 * A text input for a folder path on the server, with the subfolders of the folder being typed in a
 * list under it, as a shell completes a path (the Combobox pattern). Typing `/` lists the top
 * folders; the part after the last `/` filters them, those starting with it first. Tab, Enter on
 * the highlighted folder or a click completes one folder and adds a `/`, so its subfolders load
 * next; ArrowUp and ArrowDown move the highlight and Escape closes the list. Tab takes the first
 * folder only once part of a name is typed, so right after a `/` it leaves the field unless a
 * folder is highlighted. A folder is listed once typing pauses, and only again when the folder
 * before the last `/` changes, or, for a folder with too many subfolders for one answer, the typed
 * part; an answer that comes too late is dropped. Any path may be typed: the list only helps.
 *
 * @example
 * <FolderPathInput
 *   label="Folder"
 *   value={folder}
 *   onChange={setFolder}
 *   fetchSuggestions={(path, signal) => listFolders(path, signal)}
 * />
 */
export function FolderPathInput({
  value,
  onChange,
  fetchSuggestions,
  messages = englishMessages,
  debounceMs = 150,
  onFocus,
  ...rest
}: FolderPathInputProps) {
  // Nothing is listed until the field is used, so a page that shows it asks the server nothing.
  const [used, setUsed] = useState(false);
  const [listing, setListing] = useState<Listing | null>(null);
  const fetchRef = useRef(fetchSuggestions);
  useEffect(() => {
    fetchRef.current = fetchSuggestions;
  });

  // Folders with more subfolders than one answer holds: those are asked again with the typed part,
  // which the server filters by before it cuts the list.
  const [crowdedFolders, setCrowdedFolders] = useState<ReadonlySet<string>>(new Set());

  const parts = partsOf(value);
  const listedPath = parts === null ? null : listedPathOf(parts, crowdedFolders);

  useEffect(() => {
    if (!used || listedPath === null) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const settle = (list: FolderSuggestionList) => {
        if (controller.signal.aborted) return;
        setListing({ path: listedPath, ...list });
        const folder = partsOf(listedPath)?.folder;
        if (list.truncated && folder !== undefined) {
          setCrowdedFolders((known) => (known.has(folder) ? known : new Set(known).add(folder)));
        }
      };
      fetchRef.current(listedPath, controller.signal).then(settle, () => {
        // A folder that can't be listed has nothing to offer; any path may still be typed.
        settle({ folders: [], truncated: false });
      });
    }, debounceMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [used, listedPath, debounceMs]);

  const current = listing !== null && listing.path === listedPath ? listing : null;
  const loading = used && listedPath !== null && current === null;
  const names = current === null || parts === null ? [] : matching(current.folders, parts.typed);

  return (
    <Combobox
      spellCheck={false}
      autoCapitalize="off"
      autoCorrect="off"
      {...rest}
      value={value}
      onChange={(event) => {
        setUsed(true);
        onChange(event.target.value);
      }}
      onFocus={(event) => {
        setUsed(true);
        onFocus?.(event);
      }}
      options={names.map((name) => ({ value: name, label: `${name}/` }))}
      onSelect={(name) => {
        if (parts !== null) onChange(`${parts.folder}${name}/`);
      }}
      loading={loading}
      loadingLabel={messages.loading}
      closeOnSelect={false}
      // Right after a `/`, Tab takes only a highlighted folder, so it can leave the field: a fresh
      // disk's only subfolder, lost+found, is never what a second Tab meant.
      completeOnTab={parts !== null && parts.typed !== "" ? "active-or-first" : "active"}
      openOnFocus
      emptyLabel={current === null ? undefined : messages.empty}
      footer={current?.truncated === true ? messages.truncated : undefined}
    />
  );
}
