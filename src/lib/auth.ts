import "@tanstack/react-start/server-only";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { betterAuth } from "better-auth/minimal";
import { username } from "better-auth/plugins/username";
import { env } from "cloudflare:workers";

import { db } from "#/db";
import * as schema from "#/db/auth_schema";

import { sendMail } from "./mail";
import { hashPassword, verifyPassword } from "./password";
export const auth = betterAuth({
  appName: "Moonberry",
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "sqlite", schema }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 12,
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: 1800,
    async sendResetPassword({ user, token }) {
      const link = new URL("/login", env.BETTER_AUTH_URL);
      link.hash = "reset=" + token;
      const sent = await sendMail(
        user.email,
        "Set your Moonberry password",
        "Use this private link within 30 minutes to choose your Moonberry password. If you didn't request this, ignore this email.\n\n" +
          link.href,
      );
      if (!sent) throw new Error("Password email delivery failed");
    },
    password: { hash: hashPassword, verify: verifyPassword },
  },
  plugins: [username()],
  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 60,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/request-password-reset": { window: 300, max: 3 },
      "/sign-in/username": { window: 60, max: 5 },
    },
  },
  advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
});
