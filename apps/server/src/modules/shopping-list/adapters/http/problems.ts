import { problemTypes } from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import {
  InvalidCategoryOrder,
  InvalidItemField,
  InvalidName,
  ItemDeleteNotAllowed,
  ListDeleteNotAllowed,
  NotListOwner,
  ShoppingFavouriteNotFound,
  ShoppingHistoryEntryNotFound,
  ShoppingItemNotFound,
  ShoppingListArchived,
  ShoppingListError,
  ShoppingListNotFound,
} from "../../domain/errors.ts";

/** The problem answered for a shopping list error; any other error is left as it is. */
export function problemOf(error: unknown): unknown {
  if (!(error instanceof ShoppingListError)) return error;
  if (
    error instanceof ShoppingListNotFound ||
    error instanceof ShoppingItemNotFound ||
    error instanceof ShoppingHistoryEntryNotFound ||
    error instanceof ShoppingFavouriteNotFound
  ) {
    return new HttpProblem(404, problemTypes.notFound, { detail: error.message });
  }
  // The contract's schemas check the fields first, so these answer only a rule they lack.
  if (
    error instanceof InvalidName ||
    error instanceof InvalidItemField ||
    error instanceof InvalidCategoryOrder
  ) {
    return new HttpProblem(400, problemTypes.validationFailed, { reasons: [error.message] });
  }
  if (
    error instanceof ItemDeleteNotAllowed ||
    error instanceof ListDeleteNotAllowed ||
    error instanceof NotListOwner
  ) {
    return new HttpProblem(403, problemTypes.forbidden, { detail: error.message });
  }
  if (error instanceof ShoppingListArchived) {
    return new HttpProblem(409, problemTypes.listArchived, { detail: error.message });
  }
  return error;
}

/** Runs a handler's work, answering a shopping list error with its problem. */
export async function answeringProblems<Result>(
  work: () => Result | Promise<Result>,
): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    throw problemOf(error);
  }
}
