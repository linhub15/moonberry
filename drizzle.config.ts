import { defineConfig } from "drizzle-kit";
// D1 schema changes are applied with Wrangler from /migrations.
// This config supports inspecting/generating the auth schema independently.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/auth_schema.ts",
  out: "./drizzle-d1",
});
