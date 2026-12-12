/** Told when a session ends, so what it holds open, such as a live-updates socket, closes. */
export interface SessionEndedNotifier {
  sessionEnded(sessionId: string): void;
}
