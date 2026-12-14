import "@tanstack/react-start/server-only";
import { env } from "cloudflare:workers";

export async function sendMail(email: string, subject: string, text: string) {
  if (!env.RESEND_API_KEY || !env.RESEND_FROM) return false;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.RESEND_FROM, to: [email], subject, text }),
  }).catch(() => null);
  return response?.ok === true;
}
