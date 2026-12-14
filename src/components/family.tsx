import { useState } from "react";

import { authClient } from "#/lib/auth_client";
export type Member = {
  user_id: string;
  role: string;
  label: string;
  children: { id: string; name: string }[];
  partner: string | null;
  invited: string | null;
};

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

export function FamilySettings({
  member,
  child,
  select,
  adding,
  update,
  close,
}: {
  member: Member;
  child: Member["children"][number];
  select: (id: string) => void;
  adding: boolean;
  update: (member: Member) => void;
  close: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [draft, setDraft] = useState("");
  const [link, setLink] = useState("");
  async function submit(action: string, form: HTMLFormElement) {
    setBusy(true);
    setMessage("");
    const fields = Object.fromEntries(new FormData(form));
    try {
      if (action === "password") {
        const result = await authClient.changePassword({
          currentPassword: String(fields.current),
          newPassword: String(fields.password),
          revokeOtherSessions: true,
        });
        if (result.error) throw new Error("Check your current password and try again.");
        form.reset();
        setMessage("Password changed. Other devices were signed out.");
        return;
      }
      const result = await familyAction(action, { ...fields, userId: member.user_id });
      if (action === "profile" || action === "addChild") {
        update({
          ...member,
          label: action === "profile" ? String(fields.label).trim() : member.label,
          children:
            action === "addChild"
              ? [...member.children, result.child]
              : member.children.map((c) => (c.id === child.id ? result.child : c)),
        });
        select(result.child.id);
        close();
        return;
      }
      update({ ...member, invited: action === "invite" ? String(fields.email) : null });
      setDraft(result.draft || "");
      setLink(result.link || "");
      setMessage(
        action === "cancel"
          ? "Invitation cancelled."
          : result.sent
            ? "Invitation sent. It expires in 24 hours."
            : "Automatic delivery unavailable. Send the invitation below within 24 hours.",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <p>
        Each child has a separate journal. Both parents can view and edit every journal. Other
        households have no access. Only authorize apps you trust.
      </p>
      {adding ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit("addChild", e.currentTarget);
          }}
        >
          <label>
            Child's name
            <input name="child" required maxLength={60} autoFocus />
          </label>
          <button className="primary" disabled={busy}>
            Add child and open journal
          </button>
        </form>
      ) : (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit("profile", e.currentTarget);
            }}
          >
            <label>
              Your name
              <input required maxLength={60} name="label" defaultValue={member.label} />
            </label>
            <label>
              Rename selected child
              <input type="hidden" name="childId" value={child.id} />
              <input required maxLength={60} name="child" defaultValue={child.name} />
            </label>
            <button className="primary" disabled={busy}>
              Save settings
            </button>
          </form>
          {member.role === "owner" &&
            (member.partner ? (
              <p>Sharing with {member.partner}</p>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit("invite", e.currentTarget);
                }}
              >
                <h3>Invite a parent</h3>
                <p className="small">
                  They can view and edit every child's journal, including children added later. Each
                  link works once and expires in 24 hours.
                </p>
                <label>
                  Parent's email
                  <input name="email" type="email" required defaultValue={member.invited || ""} />
                </label>
                <button className="primary" disabled={busy}>
                  {member.invited ? "Replace invitation" : "Invite by email"}
                </button>
                {member.invited && (
                  <button
                    className="text-button"
                    type="button"
                    disabled={busy}
                    onClick={(e) => void submit("cancel", e.currentTarget.form!)}
                  >
                    Cancel invitation for {member.invited}
                  </button>
                )}
                {draft && member.invited && (
                  <>
                    <a className="primary" href={draft}>
                      Open email draft
                    </a>
                    <label>
                      Private invitation link
                      <input readOnly value={link} onFocus={(e) => e.target.select()} />
                    </label>
                  </>
                )}
              </form>
            ))}

          <details>
            <summary>Change password</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submit("password", e.currentTarget);
              }}
            >
              <label>
                Current password
                <input name="current" type="password" autoComplete="current-password" required />
              </label>
              <label>
                New password
                <input
                  name="password"
                  type="password"
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                  required
                />
              </label>
              <button className="primary" disabled={busy}>
                Change password and sign out other devices
              </button>
            </form>
          </details>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </>
  );
}
