/**
 * An in-memory copy of one store's records per member, so a component reads them synchronously
 * through `useSyncExternalStore`; IndexedDB itself only answers asynchronously.
 */
export class MemberMirror<T> {
  readonly #read: (memberId: string) => Promise<readonly T[]>;
  readonly #copies = new Map<string, readonly T[]>();
  /** The latest read per member, so an older read finishing later never overwrites it. */
  readonly #reads = new Map<string, number>();
  readonly #listeners = new Set<() => void>();
  #readCount = 0;

  constructor(read: (memberId: string) => Promise<readonly T[]>) {
    this.#read = read;
  }

  /** Listens to every change of the copies; answers the function that stops listening. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  /**
   * The member's records as last read: the same array until they change, as
   * `useSyncExternalStore` needs. The first call for a member starts reading them.
   */
  current(memberId: string): readonly T[] {
    const copy = this.#copies.get(memberId);
    if (copy !== undefined) return copy;
    if (!this.#reads.has(memberId)) void this.#reload(memberId);
    return EMPTY;
  }

  /** Reads every member's records again, as after this tab or another changed them. */
  async refresh(): Promise<void> {
    await Promise.all([...this.#reads.keys()].map((memberId) => this.#reload(memberId)));
  }

  /** Forgets every copy, as once the stores are cleared. */
  clear(): void {
    this.#copies.clear();
    this.#reads.clear();
    this.#notify();
  }

  async #reload(memberId: string): Promise<void> {
    this.#readCount += 1;
    const readNumber = this.#readCount;
    this.#reads.set(memberId, readNumber);
    let records: readonly T[];
    try {
      records = await this.#read(memberId);
    } catch (error) {
      // Without IndexedDB (a private window may refuse it) the member simply has no records here.
      console.warn("The offline records couldn't be read.", error);
      records = EMPTY;
    }
    if (this.#reads.get(memberId) !== readNumber) return;
    this.#copies.set(memberId, records);
    this.#notify();
  }

  #notify(): void {
    for (const listener of this.#listeners) listener();
  }
}

const EMPTY: readonly never[] = [];
