export function formatTime(
  iso: string,
  options: Intl.DateTimeFormatOptions = {},
): string {
  return new Date(iso).toLocaleString("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    ...options,
  });
}
