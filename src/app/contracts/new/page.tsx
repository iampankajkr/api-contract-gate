import type { Metadata } from "next";
import Link from "next/link";

import { AppHeader } from "@/components/app-header";
import { ContractEditor } from "@/components/contract-editor";
import { expectedOrder } from "@/sample/order-payloads";

export const metadata: Metadata = { title: "New contract" };

export default async function NewContractPage({
  searchParams,
}: {
  searchParams: Promise<{ example?: string | string[] }>;
}) {
  const showExample = (await searchParams).example === "order";

  return (
    <>
      <AppHeader />
      <main className="page page-narrow">
        <Link className="back-link" href="/">← All contracts</Link>
        <h1>New contract</h1>
        <p className="lead">
          {showExample
            ? "This is a filled-in example. Review the fields, save it, then run it against a broken and a corrected sample API."
            : "Describe the response the API should return. You can check a real endpoint against it afterwards."}
        </p>
        {showExample ? null : (
          <p className="lead">
            Nothing to paste yet?{" "}
            <Link className="text-link" href="/contracts/new?example=order">
              Use the order example
            </Link>
          </p>
        )}
        <ContractEditor
          initialJson={showExample ? JSON.stringify(expectedOrder, null, 2) : ""}
          initialName={showExample ? "Order details" : ""}
          initialReference={showExample ? "DEMO-101" : ""}
          key={showExample ? "example" : "blank"}
        />
      </main>
    </>
  );
}
