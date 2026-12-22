import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AppHeader } from "@/components/app-header";
import { ContractEditor } from "@/components/contract-editor";
import { getContract } from "@/server/repositories/contracts";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return { title: `Change ${getContract(id)?.name ?? "contract"}` };
}

export default async function EditContractPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const contract = getContract((await params).id);
  if (!contract) notFound();
  const { currentRevision } = contract;

  return (
    <>
      <AppHeader />
      <main className="page page-narrow">
        <Link className="back-link" href={`/contracts/${contract.id}`}>
          ← {contract.name}
        </Link>
        <h1>Change the contract</h1>
        <p className="lead">
          Saving creates revision {currentRevision.revision + 1}. Earlier reports
          stay as they are and are marked as out of date.
        </p>
        <ContractEditor
          initialJson={JSON.stringify(currentRevision.expected, null, 2)}
          revisionOf={{
            contractId: contract.id,
            nextRevision: currentRevision.revision + 1,
            schema: currentRevision.schema,
          }}
        />
      </main>
    </>
  );
}
