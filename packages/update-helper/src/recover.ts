// `sudo nothomealone update-recover` (docs/installation/updates-and-backups.md#the-helper-service):
// ends an update the helper didn't finish, such as one cut off by a power cut, from its journal.
// The wrapper refuses while a helper unit runs, so nothing else holds the journal meanwhile.
import { UpdateSteps, type ApplyDependencies } from "./apply.ts";
import { clearJournal, JournalError, readJournal, type Journal } from "./journal.ts";
import { readStatus } from "./status.ts";
import { clearWork } from "./work.ts";

/** Before the backup's snapshot is in the journal the service may be stopped, but nothing changed. */
const NOTHING_CHANGED: readonly Journal["phase"][] = ["verified", "backing-up"];

/** Runs recover; answers the exit code: 0 when nothing is left to do or it ended the update. */
export async function recover(deps: ApplyDependencies): Promise<number> {
  let journal: Journal | null;
  try {
    journal = await readJournal(deps.paths);
  } catch (error) {
    if (!(error instanceof JournalError)) throw error;
    deps.log(`recover: ${error.message}; check the service and ${deps.paths.journalFile} by hand`);
    return 1;
  }
  if (journal === null) {
    deps.log("nothing to recover");
    return 0;
  }
  // An update ends by writing its result, then removing the journal: a cut between the two leaves
  // a journal of an update that already ended, which a rollback would undo.
  const status = await readStatus(deps.paths);
  if (status?.requestId === journal.requestId && status.state !== "running") {
    await clearJournal(deps.paths);
    await clearWork(deps.paths);
    deps.log(`nothing to recover: the update to ${journal.toVersion} ended as ${status.state}`);
    return 0;
  }
  const steps = await UpdateSteps.resume(deps, journal);
  const detail = `The update to ${journal.toVersion} was cut off while ${journal.phase}`;
  const ended = NOTHING_CHANGED.includes(journal.phase)
    ? await steps.abandon("interrupted", detail)
    : await steps.rollBack("interrupted", detail);
  return ended ? 0 : 1;
}
