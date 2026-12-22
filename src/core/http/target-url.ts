const MAX_URL_LENGTH = 4_096;

export class InvalidTargetUrlError extends Error {}

export function parseTargetUrl(targetUrl: string): URL {
  if (targetUrl.length > MAX_URL_LENGTH) {
    throw new InvalidTargetUrlError("The address is too long.");
  }

  let url: URL | null = null;
  try {
    url = new URL(targetUrl);
  } catch {
    // Reported below together with unsupported schemes such as "localhost:".
  }

  if (!url || (url.protocol !== "http:" && url.protocol !== "https:")) {
    throw new InvalidTargetUrlError(
      "Enter a full address that starts with http:// or https://.",
    );
  }
  if (url.username || url.password) {
    throw new InvalidTargetUrlError(
      "Remove the username and password from the address, and enter them under Authorization. Addresses are saved.",
    );
  }

  return url;
}
