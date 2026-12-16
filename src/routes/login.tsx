import { Button } from "@base-ui/react/button";
import { Input } from "@base-ui/react/input";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import type { FormEvent } from "react";

import { familyAction } from "#/components/family";
import { authClient } from "#/lib/auth_client";
export const Route = createFileRoute("/login")({ component: Login });
function Login() {
  const [token, setToken] = useState("");
  useEffect(() => {
    setToken(window.location.hash.slice(1));
  }, []);
  const [requesting, setRequesting] = useState(false);
  const [notice, setNotice] = useState("");
  const reset = token.startsWith("reset=");
  const joining = !!token && !reset;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    const form = new FormData(e.currentTarget);
    try {
      const username = String(form.get("username") || "").trim();
      const password = String(form.get("password"));
      if (requesting) {
        const result = await authClient.requestPasswordReset({ email: username.toLowerCase() });
        if (result.error) throw new Error("Could not send a link. Try again in a few minutes.");
        setNotice(
          "If this address has an account, check your inbox for a link valid for 30 minutes.",
        );
        return;
      }
      if (reset) {
        const result = await authClient.resetPassword({
          token: token.slice(6),
          newPassword: password,
        });
        if (result.error) throw new Error("This link may have expired. Request another link.");
        window.history.replaceState(window.history.state, "", "/login");
        setToken("");
        setNotice("Password saved. Sign in with your email and new password.");
        return;
      }
      if (joining) {
        await familyAction("accept", { token, ...Object.fromEntries(form) });
        window.history.replaceState(window.history.state, "", "/login");
        setToken("");
      }
      const result = username.includes("@")
        ? await authClient.signIn.email({ email: username.toLowerCase(), password })
        : await authClient.signIn.username({ username: username.toLowerCase(), password });
      if (result.error) setError("Could not sign in. Check your credentials or try again shortly.");
      else {
        const next = new URLSearchParams(window.location.search).get("next");
        window.location.replace(
          next?.startsWith("/authorize?") ||
            next === "/connections" ||
            next?.startsWith("/connections?")
            ? next
            : "/",
        );
      }
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to connect. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-wrap">
      <Link to="/" className="brand">
        <span className="brand-mark">☾</span> moonberry
      </Link>
      <div className="login-card">
        <span className="eyebrow">A LITTLE LESS TO REMEMBER</span>
        <h1>
          {reset
            ? "Choose a password"
            : requesting
              ? "Set your password"
              : joining
                ? "Join your household"
                : "Care, together."}
        </h1>
        <p>
          {requesting
            ? "Enter your account email to receive a private link."
            : "One journal per child. Entries are private to your household."}
        </p>
        <form key={reset ? "reset" : requesting ? "request" : "login"} onSubmit={submit}>
          {joining && (
            <label>
              Invited email
              <Input name="email" type="email" autoComplete="email" required />
            </label>
          )}
          {!reset && (
            <label>
              {requesting ? "Email" : joining ? "Username" : "Email or username"}
              <Input
                name="username"
                type={requesting ? "email" : "text"}
                autoComplete="username"
                placeholder={joining ? "Choose your username" : "Your email address"}
                required
                autoCapitalize="none"
                spellCheck={false}
              />
            </label>
          )}
          {!requesting && (
            <label>
              {reset ? "New password" : "Password"}
              <Input
                name="password"
                type="password"
                autoComplete={token ? "new-password" : "current-password"}
                minLength={token ? 12 : 1}
                placeholder={token ? "At least 12 characters" : ""}
                required
              />
            </label>
          )}
          {notice && <p role="status">{notice}</p>}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <Button type="submit" className="primary" disabled={busy}>
            {busy
              ? "Please wait…"
              : requesting
                ? "Email me a link"
                : reset
                  ? "Save password"
                  : joining
                    ? "Create account"
                    : "Sign in"}
          </Button>
        </form>
        {!joining && (
          <Button
            className="text-button"
            disabled={busy}
            onClick={() => {
              setRequesting(!requesting);
              setNotice("");
              setError("");
              setToken("");
              window.history.replaceState(window.history.state, "", "/login");
            }}
          >
            {requesting ? "Back to sign in" : "Set or reset password"}
          </Button>
        )}
        <p className="small">
          Private family access. Add Moonberry to your home screen after signing in.
        </p>
      </div>
    </main>
  );
}
