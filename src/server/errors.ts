/** An error whose message is safe and useful to show to the user. */
export class AppError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
/** One line for the local console, without credentials. */
export function describe(error: unknown): string {
  return (error instanceof Error ? error.message : String(error))
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/\b(?:sk-|ek[-_])[\w-]+/g, "[redacted]")
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, "[redacted]")
    .slice(0, 600);
}
