import { Sidebar } from "@/components/sidebar";
import { listChecks } from "@/server/repositories/checks";

export const dynamic = "force-dynamic";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="shell">
      <Sidebar checks={listChecks()} />
      <main className="main">{children}</main>
    </div>
  );
}
