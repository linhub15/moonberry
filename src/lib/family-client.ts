export async function familyAction(action: string, fields: Record<string, unknown>) {
  const response = await fetch("/api/family", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...fields }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Could not update your household.");
  return data;
}
