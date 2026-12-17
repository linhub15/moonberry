import { env } from "cloudflare:workers";

type Area = "journal-read" | "journal-save" | "family" | "live" | "mcp" | "auth" | "app";
type Outcome = "ok" | "4xx" | "5xx" | "exception";

function area(request: Request): Area {
  const path = new URL(request.url).pathname;
  if (path === "/api/events") return request.method === "POST" ? "journal-save" : "journal-read";
  if (path === "/api/family") return "family";
  if (path === "/api/live") return "live";
  if (path === "/mcp") return "mcp";
  if (
    path.startsWith("/api/auth/") ||
    ["/authorize", "/register", "/token", "/connections"].includes(path)
  )
    return "auth";
  return "app";
}

function record(category: Area | "tool" | "notification", outcome: Outcome) {
  try {
    env.HEALTH.writeDataPoint({ blobs: [category, outcome] });
  } catch {}
}

export function recordFailure(operation: "tool" | "notification") {
  record(operation, "exception");
}

export async function monitorRequest<T extends { status: number }>(
  request: Request,
  dispatch: () => Promise<T>,
) {
  const category = area(request);
  try {
    const response = await dispatch();
    record(category, response.status >= 500 ? "5xx" : response.status >= 400 ? "4xx" : "ok");
    return response;
  } catch (error) {
    record(category, "exception");
    throw error;
  }
}
