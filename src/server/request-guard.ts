/**
 * The app has no login: whoever can send it a request can read contracts and
 * make this machine call other hosts. Two browser attacks can reach a server
 * that only listens on localhost, and these checks stop both:
 *
 * - DNS rebinding: another site points its own domain at 127.0.0.1. The Host
 *   header still carries that domain, so unknown hosts are refused.
 * - Cross-site requests: another site posts to localhost. Browsers attach an
 *   Origin header, so a write from a different origin is refused.
 */
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

export interface GuardedRequest {
  method: string;
  headers: Headers;
}

export interface Refusal {
  code: string;
  message: string;
  status: number;
}

function hostName(host: string): string | null {
  try {
    return new URL(`http://${host}`).hostname;
  } catch {
    return null;
  }
}

export function refuseRequest(
  { method, headers }: GuardedRequest,
  allowedHosts: string = process.env.API_CONTRACT_GATE_ALLOWED_HOSTS ?? "",
): Refusal | null {
  const host = headers.get("host") ?? "";
  const name = hostName(host);
  const allowed = [
    ...LOCAL_HOSTS,
    ...allowedHosts
      .split(",")
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean),
  ];

  if (!name || !allowed.includes(name)) {
    return {
      code: "HOST_NOT_ALLOWED",
      message:
        "This host name is not allowed. Open the app at localhost, or add the host to API_CONTRACT_GATE_ALLOWED_HOSTS.",
      status: 403,
    };
  }

  if (method === "GET" || method === "HEAD") return null;

  const origin = headers.get("origin");
  if (origin !== null) {
    let originHost: string | null = null;
    try {
      originHost = new URL(origin).host;
    } catch {
      // "null" and malformed origins stay refused.
    }
    if (originHost !== new URL(`http://${host}`).host) {
      return {
        code: "CROSS_ORIGIN_REQUEST",
        message: "Requests from other websites are not allowed.",
        status: 403,
      };
    }
  }

  if (
    method === "POST" &&
    headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
      "application/json"
  ) {
    return {
      code: "UNSUPPORTED_CONTENT_TYPE",
      message: "Send the request body as application/json.",
      status: 415,
    };
  }

  return null;
}
