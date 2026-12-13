import type { SsoCallbackError } from "@nothomealone/contracts";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

/** The `?error=` of the address, when it is one of `handled`. */
function errorIn<E extends SsoCallbackError>(
  searchStr: string,
  handled: readonly E[],
): E | undefined {
  const error = new URLSearchParams(searchStr).get("error");
  return handled.find((candidate) => candidate === error);
}

/**
 * Why the SSO callback sent the browser back here (`?error=`, decision 0002), when it is one this
 * page explains. The error is kept and taken off the address, so a reload or a link to the page
 * doesn't say it again; the other search params stay.
 */
export function useSsoCallbackError<E extends SsoCallbackError>(
  handled: readonly E[],
): E | undefined {
  const navigate = useNavigate();
  const { pathname, searchStr, hash } = useLocation();
  const fromAddress = errorIn(searchStr, handled);
  const [error, setError] = useState(fromAddress);
  // Kept as the address changes: another round trip may bring another error.
  if (fromAddress !== undefined && fromAddress !== error) setError(fromAddress);

  useEffect(() => {
    if (fromAddress === undefined) return;
    const search = new URLSearchParams(searchStr);
    search.delete("error");
    const rest = search.toString();
    void navigate({
      href: `${pathname}${rest === "" ? "" : `?${rest}`}${hash === "" ? "" : `#${hash}`}`,
      replace: true,
    });
  }, [fromAddress, navigate, pathname, searchStr, hash]);

  return error;
}
