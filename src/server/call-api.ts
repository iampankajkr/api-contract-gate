import type { FetchOutcome, RunOutcome } from "@/core/validation/run-validation";
import type { ApiRequest } from "@/core/http/api-request";
import { SAMPLE_PATH } from "@/sample/order-payloads";

/**
 * The sample API is part of this app. Behind a container or proxy, the address
 * in the browser may not lead back to the app, so it is called directly.
 */
export function routeRequest(request: ApiRequest, incoming: Request): ApiRequest {
  const url = new URL(request.url);
  if (url.pathname !== SAMPLE_PATH || url.host !== incoming.headers.get("host")) {
    return request;
  }

  const origin =
    process.env.API_CONTRACT_GATE_INTERNAL_ORIGIN ??
    `http://127.0.0.1:${process.env.PORT ?? "3000"}`;
  return { ...request, url: new URL(url.pathname + url.search, origin).href };
}

/** Inside a container, localhost is the container and not the user's machine. */
export function explainFailure(
  { status, detail }: Pick<RunOutcome | FetchOutcome, "status" | "detail">,
  targetUrl: string,
): string | null {
  const isLoopback = ["localhost", "127.0.0.1", "[::1]"].includes(
    new URL(targetUrl).hostname,
  );
  return process.env.API_CONTRACT_GATE_CONTAINER === "1" &&
    status === "network_failed" &&
    isLoopback
    ? "The app runs in a container, where localhost is the container itself. To reach an API on your machine, use host.docker.internal in place of localhost."
    : detail;
}
