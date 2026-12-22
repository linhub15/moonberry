import { Button } from "@base-ui/react/button";
import { Input } from "@base-ui/react/input";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState, useSyncExternalStore, type SubmitEvent } from "react";

import { authClient } from "#/lib/auth_client";
import { familyAction } from "#/lib/family-client";
import { formText } from "#/lib/form-text";
import { loginLabels } from "#/lib/labels";

export const Route = createFileRoute("/login")({ component: Login });
function Login() {
  const router = useRouter();
  const token = useSyncExternalStore(
    router.history.subscribe,
    () => router.history.location.hash.slice(1),
    () => "",
  );
  function clearToken() {
    router.history.replace("/login");
  }
  const [requesting, setRequesting] = useState(false);
  const [notice, setNotice] = useState("");
  const reset = token.startsWith("reset=");
  const joining = !!token && !reset;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    await authenticate(new FormData(e.currentTarget))
      .catch((error: unknown) =>
        setError(
          error instanceof Error
            ? error.message
            : "Unable to connect. Check your connection and try again.",
        ),
      )
      .finally(() => setBusy(false));
  }

  async function authenticate(form: FormData) {
    const username = formText(form.get("username")).trim();
    const password = formText(form.get("password"));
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
      clearToken();
      setNotice("Password saved. Sign in with your email and new password.");
      return;
    }
    const invitation = { token, ...Object.fromEntries(form) };
    const rejoin = joining && (await familyAction("accept", invitation)).signIn;
    if (joining && !rejoin) clearToken();
    const result = username.includes("@")
      ? await authClient.signIn.email({ email: username.toLowerCase(), password })
      : await authClient.signIn.username({ username: username.toLowerCase(), password });
    if (result.error) setError("Could not sign in. Check your credentials or try again shortly.");
    else {
      if (rejoin) {
        await familyAction("accept", { ...invitation, rejoin: true });
        clearToken();
      }
      const next = new URLSearchParams(window.location.search).get("next");
      window.location.replace(
        next?.startsWith("/authorize?") ||
          next === "/connections" ||
          next?.startsWith("/connections?")
          ? next
          : "/",
      );
    }
  }
  return (
    <main className="login-wrap">
      <Link
        to="/"
        className="flex items-center justify-center gap-inline text-hero/heading font-emphasis tracking-[-1.3px] phone:text-title"
      >
        <span className="brand-mark">☾</span> moonberry
      </Link>
      <div className="card p-7 phone:p-5">
        <span className="text-micro font-control tracking-[1.7px] text-accent">
          A LITTLE LESS TO REMEMBER
        </span>
        <h1 className="mt-inline">
          {reset
            ? loginLabels.choosePassword
            : requesting
              ? loginLabels.setPassword
              : joining
                ? loginLabels.join
                : "Care, together."}
        </h1>
        <p className="mt-stack mb-5 text-detail text-muted">
          {requesting
            ? "Enter your account email to receive a private link."
            : joining
              ? "Returning caregivers should use their existing username and password."
              : "One journal per child. Entries are private to your household."}
        </p>
        <form
          key={reset ? "reset" : requesting ? "request" : joining ? "join" : "login"}
          onSubmit={(event) => void submit(event)}
        >
          {joining && (
            <label>
              {loginLabels.invitedEmail}
              <Input name="email" type="email" autoComplete="email" required />
            </label>
          )}
          {!reset && (
            <label>
              {requesting
                ? loginLabels.email
                : joining
                  ? loginLabels.username
                  : loginLabels.identifier}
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
              {reset ? loginLabels.newPassword : loginLabels.password}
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
          {notice && (
            <p className="mt-stack mb-5 text-detail text-muted" role="status">
              {notice}
            </p>
          )}
          {error && (
            <p role="alert" className="error mt-stack mb-5">
              {error}
            </p>
          )}
          <Button type="submit" className="primary" disabled={busy}>
            {busy
              ? loginLabels.wait
              : requesting
                ? loginLabels.sendLink
                : reset
                  ? loginLabels.savePassword
                  : joining
                    ? loginLabels.create
                    : loginLabels.signIn}
          </Button>
        </form>
        {!joining && (
          <Button
            className="text-button mt-2.5"
            disabled={busy}
            onClick={() => {
              setRequesting((current) => !current);
              setNotice("");
              setError("");
              clearToken();
            }}
          >
            {requesting ? loginLabels.back : loginLabels.reset}
          </Button>
        )}
        <p className="mt-stack text-caption text-muted">
          Private family access. Add Moonberry to your home screen after signing in.
        </p>
      </div>
    </main>
  );
}
