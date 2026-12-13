import { useLayoutEffect, useState } from "react";

/** A link's token, from the page's fragment (`#<token>`), or undefined without one. */
export function tokenFromFragment(hash: string): string | undefined {
  const token = (hash.startsWith("#") ? hash.slice(1) : hash).trim();
  return token === "" ? undefined : token;
}

/**
 * The token of the link that opened the page (a set-up link, an invitation), kept in memory only
 * and taken off the address, so it stays out of the history, a bookmark or a shared screen. A link
 * pasted while the page is open changes only the fragment, so the page takes a token from each
 * `hashchange` too. A layout effect, so the address is cleared before the page asks the server
 * anything.
 */
export function useTokenFromAddress(): string | undefined {
  const [token, setToken] = useState(() => tokenFromFragment(window.location.hash));
  useLayoutEffect(() => {
    function takeTokenFromAddress() {
      const fromAddress = tokenFromFragment(window.location.hash);
      if (fromAddress === undefined) return;
      setToken(fromAddress);
      const { pathname, search } = window.location;
      window.history.replaceState(window.history.state, "", `${pathname}${search}`);
    }
    takeTokenFromAddress();
    window.addEventListener("hashchange", takeTokenFromAddress);
    return () => {
      window.removeEventListener("hashchange", takeTokenFromAddress);
    };
  }, []);
  return token;
}
