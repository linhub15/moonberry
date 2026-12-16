export function warnSlowQuery(
  operation: "snapshot" | "changes" | "write" | "mcp",
  meta: { duration: number } | undefined,
) {
  if (meta && meta.duration >= 100) {
    console.warn("Slow journal query", { operation, durationMs: Math.round(meta.duration) });
  }
}
