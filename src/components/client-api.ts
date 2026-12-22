/** Calls the app's own API and turns every failure into a readable message. */
export async function callApp<T>(
  path: string,
  method: "POST" | "PUT" | "DELETE",
  body?: unknown,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("The app did not answer. Check that it is still running.");
  }

  if (response.status === 204) return undefined as T;
  const result = (await response.json().catch(() => null)) as
    | (T & { error?: { message?: string } })
    | null;
  if (!response.ok || !result) {
    throw new Error(
      result?.error?.message ??
        "Something went wrong. The terminal running the app shows the error.",
    );
  }
  return result;
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}
