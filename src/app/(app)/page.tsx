import Link from "next/link";

import { Example } from "@/components/example";
import { LocalTime } from "@/components/local-time";
import { ResultLabel } from "@/components/result-label";
import { SampleButton } from "@/components/sample-button";
import { listChecks } from "@/server/repositories/checks";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const checks = listChecks();

  if (checks.length === 0) {
    return (
      <div className="page welcome">
        <h1>Check that an API returns what you expect</h1>
        <p className="lead">
          Screens break when an API leaves out a field or changes its type. Save
          the response you expect, then compare new ones with it by calling the
          API or pasting a response.
        </p>
        <div className="button-row">
          <SampleButton primary />
          <Link className="button" href="/checks/new">New check</Link>
        </div>
        <Example />
      </div>
    );
  }

  return (
    <div className="page">
      <header className="page-head">
        <h1>Checks</h1>
        <SampleButton />
      </header>
      <div className="table-scroll">
        <table className="checks-table">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Last result</th>
              <th scope="col">Compared</th>
              <th scope="col">Request</th>
            </tr>
          </thead>
          <tbody>
            {checks.map((check) => (
              <tr key={check.id}>
                <th scope="row">
                  <Link href={`/checks/${check.id}`}>{check.name}</Link>
                </th>
                <td><ResultLabel outcome={check.lastRun} /></td>
                <td>
                  {check.lastRun ? (
                    <LocalTime value={check.lastRun.createdAt} />
                  ) : (
                    "–"
                  )}
                </td>
                <td>
                  {check.targetUrl ? (
                    <code>{check.method} {check.targetUrl}</code>
                  ) : (
                    "Not set"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
