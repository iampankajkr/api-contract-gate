import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ResultView } from "@/components/result-view";
import { getRun } from "@/server/repositories/runs";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const run = getRun((await params).id);
  return { title: run ? `Result of ${run.checkName}` : "Not found" };
}

export default async function RunPage({ params }: PageProps) {
  const run = getRun((await params).id);
  if (!run) notFound();

  return (
    <div className="page">
      <header className="page-head">
        <h1>{run.checkName}</h1>
        <Link className="button" href={`/checks/${run.checkId}`}>Open the check</Link>
      </header>
      <ResultView linkToReport={false} run={run} />
    </div>
  );
}
