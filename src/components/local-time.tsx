"use client";

import { useSyncExternalStore } from "react";

import { formatTime } from "@/components/format";

const subscribe = () => () => {};

/**
 * The server can run in another time zone, for example in a container. It
 * names its zone, and the browser then shows the reader's own time.
 */
export function LocalTime({ value }: { value: string }) {
  const text = useSyncExternalStore(
    subscribe,
    () => formatTime(value),
    () => formatTime(value, { timeZoneName: "short" }),
  );
  return <time dateTime={value}>{text}</time>;
}
