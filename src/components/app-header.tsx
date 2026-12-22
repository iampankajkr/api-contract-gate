import Link from "next/link";

export function AppHeader() {
  return (
    <header className="topbar">
      <Link className="brand" href="/">
        <span aria-hidden="true" className="brand-mark">AC</span>
        <span>API Contract Gate</span>
      </Link>
      <span className="local-pill">Runs on this machine</span>
    </header>
  );
}
