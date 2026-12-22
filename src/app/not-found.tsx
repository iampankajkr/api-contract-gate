import Link from "next/link";

export default function NotFound() {
  return (
    <div className="page message-page">
      <h1>Nothing here</h1>
      <p className="lead">This check or result does not exist, or it was deleted.</p>
      <Link className="button button-primary" href="/">All checks</Link>
    </div>
  );
}
