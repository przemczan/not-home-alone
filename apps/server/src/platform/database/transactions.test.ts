import { expect, it } from "vitest";
import { IN_MEMORY, openDatabase } from "./open.ts";
import { Transactions } from "./transactions.ts";

function opened() {
  const { sqlite } = openDatabase(IN_MEMORY);
  sqlite.exec("CREATE TABLE notes (text TEXT NOT NULL)");
  const transactions = new Transactions(sqlite);
  const told: string[] = [];
  return {
    transactions,
    told,
    /** Writes the text, and tells of it once it has committed. */
    write: (text: string): void => {
      sqlite.prepare("INSERT INTO notes VALUES (?)").run(text);
      transactions.afterCommit(() => {
        expect(sqlite.inTransaction).toBe(false);
        told.push(text);
      });
    },
    written: () => sqlite.prepare("SELECT text FROM notes").pluck().all(),
  };
}

it("tells of what was written only after the outermost commit, in order", () => {
  const { transactions, told, write, written } = opened();
  transactions.run(() => {
    write("first");
    transactions.run(() => {
      write("second");
    });
    expect(told).toEqual([]);
  });
  expect(told).toEqual(["first", "second"]);
  expect(written()).toEqual(["first", "second"]);
});

it("neither keeps nor tells of what was rolled back, an inner part alone included", () => {
  const { transactions, told, write, written } = opened();
  const failing = (): void => {
    write("lost");
    throw new Error("refused");
  };
  expect(() => {
    transactions.run(failing);
  }).toThrow("refused");
  transactions.run(() => {
    write("kept");
    expect(() => {
      transactions.run(failing);
    }).toThrow("refused");
  });
  expect(told).toEqual(["kept"]);
  expect(written()).toEqual(["kept"]);
});

it("runs an action at once when no transaction is open", () => {
  const { told, write } = opened();
  write("alone");
  expect(told).toEqual(["alone"]);
});
