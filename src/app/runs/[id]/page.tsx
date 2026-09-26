import Link from "next/link";
import { notFound } from "next/navigation";

import { ReportView } from "@/components/report-view";
import { getValidationRun } from "@/server/repositories/runs";

export const dynamic = "force-dynamic";

export default async function RunReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const run = getValidationRun(id);
  if (!run) notFound();

  return (
    <main className="app-shell">
      <nav className="topbar">
        <Link className="brand" href="/">
          <span className="brand-mark">AC</span>
          <span>API Contract Gate</span>
        </Link>
        <span className="local-pill">Stored report</span>
      </nav>
      <div className="report-shell">
        <Link className="back-link" href={`/contracts/${run.contractId}`}>
          ← Back to contract
        </Link>
        <ReportView run={run} />
      </div>
    </main>
  );
}
