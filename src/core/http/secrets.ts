/** Stands in for a secret that was left out when something was saved. */
export const NOT_SAVED = "<not saved>";

/** Short codes that are often sent as numbers. */
const CODE_WORDS = new Set(["otp", "totp", "mpin", "tpin", "cvv", "2fa", "twofa"]);

function isSecretCode(name: string): boolean {
  const words = name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/);
  // A PIN code is a postal address, so "pin" counts only as the last word.
  return words.some((word) => CODE_WORDS.has(word)) || words.at(-1) === "pin";
}

/** Tells by its name whether a field holds a password, token or key. */
export function isSecretName(name: string): boolean {
  const plain = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  return (
    /passw|passphrase|passcode|pwd|secret(?!ar)|credential|jwt$|sessionid$/.test(plain) ||
    /(api|access|private|auth)key$/.test(plain) ||
    // Some APIs call the ID of a page or a financial instrument a token.
    /(?<!instrument|exchange|symbol|page)token$/.test(plain) ||
    isSecretCode(name)
  );
}

export function isSecretHeader(name: string): boolean {
  return isSecretName(name) || /auth|cookie|session|key$/i.test(name);
}

/**
 * Replaces secret values in JSON text. Working on the text keeps its layout
 * and any number that JavaScript cannot represent exactly, and also covers a
 * response that was cut short.
 */
export function maskSecrets(json: string, numberMask = "0"): string {
  return json.replace(
    /"((?:[^"\\]|\\.)*)"(?:(\s*:\s*)("(?:[^"\\]|\\.)*(?:"|$)|-?\d[\d.eE+-]*)?)?/g,
    (match, name: string, colon?: string, value?: string) => {
      if (!colon || !value || value === '""' || !isSecretName(name)) return match;
      const isText = value.startsWith('"');
      if (!isText && !isSecretCode(name) && !/pass|pwd/i.test(name)) return match;
      return `"${name}"${colon}${isText ? JSON.stringify(NOT_SAVED) : numberMask}`;
    },
  );
}

export function isJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}
