import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AppHeader } from "@/components/app-header";
import { ReportView } from "@/components/report-view";
import { getValidationRun } from "@/server/repositories/runs";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const run = getValidationRun(id);
  return { title: run ? `Report for ${run.contractName}` : "Not found" };
}

export default async function RunReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const run = getValidationRun((await params).id);
  if (!run) notFound();

  return (
    <>
      <AppHeader />
      <main className="page page-narrow">
        <div className="page-actions">
          <Link className="back-link" href={`/contracts/${run.contractId}`}>
            ← {run.contractName}
          </Link>
          <Link
            className="button button-secondary"
            href={`/contracts/${run.contractId}?from=${run.id}`}
          >
            Check again
          </Link>
        </div>
        <ReportView run={run} />
      </main>
    </>
  );
}
