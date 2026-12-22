import type { ReactNode } from "react";

function Icon({ children, size = 16 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      className="icon"
      fill="none"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.75"
      viewBox="0 0 16 16"
      width={size}
    >
      {children}
    </svg>
  );
}

export const PlusIcon = () => <Icon><path d="M8 3v10M3 8h10" /></Icon>;
export const CheckIcon = () => <Icon><path d="M3.5 8.5l3 3 6-7" /></Icon>;
export const CrossIcon = () => <Icon><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" /></Icon>;
export const DownloadIcon = () => (
  <Icon><path d="M8 2.5v7M5 7l3 3 3-3M3 13h10" /></Icon>
);

/** Product mark: two matching lines and a tick. */
export function BrandMark() {
  return (
    <svg aria-hidden="true" className="brand-mark" height="26" viewBox="0 0 32 32" width="26">
      <rect fill="#1f5ad6" height="32" rx="8" width="32" />
      <path
        d="M9 16.5l4.5 4.5L23 11.5"
        fill="none"
        stroke="#fff"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="3.2"
      />
    </svg>
  );
}
