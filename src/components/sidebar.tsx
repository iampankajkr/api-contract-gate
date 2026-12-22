"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { BrandMark, PlusIcon } from "@/components/icons";
import { shortResult } from "@/components/result-text";
import type { CheckSummary } from "@/core/contracts/types";

export function Sidebar({ checks }: { checks: CheckSummary[] }) {
  const pathname = usePathname();

  return (
    <aside className="sidebar">
      <Link className="brand" href="/">
        <BrandMark />
        API Contract Gate
      </Link>
      <Link className="button" href="/checks/new">
        <PlusIcon /> New check
      </Link>

      <nav aria-label="Checks" className="check-nav">
        {checks.length > 0 ? <span className="nav-title">Checks</span> : null}
        <ul>
          {checks.map((check) => {
            const { label, tone } = shortResult(check.lastRun);
            const href = `/checks/${check.id}`;
            return (
              <li key={check.id}>
                <Link
                  aria-current={
                    pathname === href || pathname.startsWith(`${href}/`)
                      ? "page"
                      : undefined
                  }
                  href={href}
                  title={`${check.name}: ${label}`}
                >
                  <span aria-hidden="true" className={`dot tone-${tone}`} />
                  <span className="nav-name">{check.name}</span>
                  <span className="sr-only">, {label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="sidebar-foot">
        <Link
          aria-current={pathname === "/how-it-works" ? "page" : undefined}
          href="/how-it-works"
        >
          How it works
        </Link>
        <p>Your checks stay on this machine.</p>
      </div>
    </aside>
  );
}
