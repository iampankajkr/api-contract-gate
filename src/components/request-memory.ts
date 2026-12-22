import { useSyncExternalStore } from "react";

import { withoutSecrets, type ApiRequest } from "@/core/http/api-request";

const keyFor = (checkId: string) => `request:${checkId}`;

/**
 * Secrets are never saved with a check. This keeps them in the browser tab, so
 * nobody has to enter a token again for every run. Closing the tab drops them.
 */
export function rememberRequest(checkId: string, request: ApiRequest): void {
  try {
    sessionStorage.setItem(keyFor(checkId), JSON.stringify(request));
  } catch {
    // Storage can be full or turned off. The values are then entered again.
  }
}

export function forgetRequest(checkId: string): void {
  try {
    sessionStorage.removeItem(keyFor(checkId));
  } catch {
    // Nothing was stored.
  }
}

/** Returns the saved request, with its secrets when this tab still has them. */
export function recallRequest(checkId: string, saved: ApiRequest): ApiRequest {
  try {
    const stored = JSON.parse(
      sessionStorage.getItem(keyFor(checkId)) ?? "null",
    ) as ApiRequest | null;
    // The check may have been changed in another tab since.
    if (
      stored &&
      JSON.stringify(withoutSecrets(stored)) === JSON.stringify(saved)
    ) {
      return stored;
    }
  } catch {
    // Use what was saved.
  }
  return saved;
}

const subscribe = () => () => {};

/** False while the page is still the one the server made. */
export function useInBrowser(): boolean {
  return useSyncExternalStore(subscribe, () => true, () => false);
}
