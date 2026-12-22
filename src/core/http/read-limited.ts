export class BodyTooLargeError extends Error {
  constructor(readonly limitBytes: number) {
    super(`Body is larger than ${limitBytes} bytes`);
  }
}

/** Reads a body as UTF-8 text and stops as soon as it passes the limit. */
export async function readLimitedText(
  source: Request | Response,
  limitBytes: number,
): Promise<string> {
  if (Number(source.headers.get("content-length")) > limitBytes) {
    await source.body?.cancel();
    throw new BodyTooLargeError(limitBytes);
  }
  if (!source.body) return "";

  const reader = source.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    received += value.byteLength;
    if (received > limitBytes) {
      await reader.cancel();
      throw new BodyTooLargeError(limitBytes);
    }
    text += decoder.decode(value, { stream: true });
  }
}
