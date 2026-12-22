/** Names a check after its address when the person leaves the name empty. */
export function defaultCheckName(targetUrl: string): string {
  try {
    const url = new URL(targetUrl);
    const path = url.pathname.replace(/\/+$/, "");
    return (path || url.host).slice(0, 120);
  } catch {
    return "Untitled check";
  }
}
