import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CheckEditor } from "@/components/check-editor";
import { DeleteCheck } from "@/components/delete-check";
import { getCheck } from "@/server/repositories/checks";

export const metadata: Metadata = { title: "Edit check" };

export default async function EditCheckPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const check = getCheck((await params).id);
  if (!check) notFound();

  return (
    <div className="page">
      <header className="page-head"><h1>Edit {check.name}</h1></header>
      <CheckEditor check={check} />
      <DeleteCheck checkId={check.id} />
    </div>
  );
}
