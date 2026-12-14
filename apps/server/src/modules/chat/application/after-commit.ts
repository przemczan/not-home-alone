/** What a change leaves to do once its transaction commits, such as publishing its live events. */
export type AfterCommit = () => void;

export const nothingAfterCommit: AfterCommit = () => undefined;
