import Link from "next/link";

import { AppHeader } from "@/components/app-header";

export default function NotFound() {
  return (
    <>
      <AppHeader />
      <main className="page page-narrow">
        <h1>Nothing here</h1>
        <p className="lead">
          This contract or report does not exist, or it was deleted.
        </p>
        <Link className="button button-primary" href="/">All contracts</Link>
      </main>
    </>
  );
}
