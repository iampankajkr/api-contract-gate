import type { Metadata } from "next";

import { CheckEditor } from "@/components/check-editor";

export const metadata: Metadata = { title: "New check" };

export default function NewCheckPage() {
  return (
    <div className="page">
      <header className="page-head"><h1>New check</h1></header>
      <CheckEditor />
    </div>
  );
}
