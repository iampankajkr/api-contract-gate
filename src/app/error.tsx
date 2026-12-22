"use client";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <div className="page message-page">
      <h1>This page could not be loaded</h1>
      <p className="lead">
        The app may not be able to open its database. The terminal running the app
        shows the exact error.
      </p>
      <button className="button button-primary" onClick={() => retry()} type="button">
        Try again
      </button>
    </div>
  );
}
