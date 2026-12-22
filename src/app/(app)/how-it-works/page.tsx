import type { Metadata } from "next";
import Link from "next/link";

import { Example } from "@/components/example";
import { SampleButton } from "@/components/sample-button";

export const metadata: Metadata = { title: "How it works" };

export default function HowItWorksPage() {
  return (
    <div className="page welcome">
      <h1>How it works</h1>
      <p className="lead">
        An app and its API have an agreement: which fields come back, and what
        type each one is. This tool checks that the API keeps it.
      </p>
      <Example />

      <h2>What you do</h2>
      <ol className="steps">
        <li>
          <strong>Get the current response.</strong> Paste a cURL command, or
          enter the request yourself, and send it. You can also paste a
          response.
        </li>
        <li>
          <strong>Edit it until it is what you expect, and save it.</strong>{" "}
          Change types, add or remove fields, and untick fields that are
          optional.
        </li>
        <li>
          <strong>Compare.</strong> Call the API or paste a response at any
          time, and see every field that differs from what you saved.
        </li>
      </ol>

      <h2>What is compared</h2>
      <ul className="plain-list">
        <li>Field names and types are compared. Values are not.</li>
        <li>
          Every field is required unless you say otherwise. Extra fields are
          fine.
        </li>
        <li>
          Lists are compared item by item, however many items come back.
        </li>
      </ul>

      <div className="button-row">
        <SampleButton primary />
        <Link className="button" href="/checks/new">New check</Link>
      </div>
    </div>
  );
}
