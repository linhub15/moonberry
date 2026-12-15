import { Button } from "@base-ui/react/button";
import { Input } from "@base-ui/react/input";
import moment from "moment-timezone";
import { useState } from "react";

import { authClient } from "#/lib/auth_client";
import { genders, type Child } from "#/lib/child";
export type Member = {
  user_id: string;
  role: string;
  label: string;
  children: Child[];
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

function ChildFields({ child }: { child?: Child }) {
  const [gender, setGender] = useState(child?.gender ?? "");
  return (
    <>
      <label>
        Child's name
        <Input name="child" required maxLength={60} defaultValue={child?.name} autoFocus={!child} />
      </label>
      <label>
        Birthdate
        <Input
          name="birthdate"
          type="date"
          max={moment().format("YYYY-MM-DD")}
          defaultValue={child?.birthdate ?? ""}
        />
      </label>
      <input
        type="hidden"
        name="timezone"
        value={Intl.DateTimeFormat().resolvedOptions().timeZone}
      />
      <input type="hidden" name="gender" value={gender} />
      <div role="group" aria-label="Gender">
        <p className="field-label">Gender</p>
        <div className="choices">
          {[...genders, ""].map((option) => (
            <Button
              key={option}
              type="button"
              aria-pressed={gender === option}
              onClick={() => setGender(option)}
            >
              {option || "Unspecified"}
            </Button>
          ))}
        </div>
      </div>
    </>
  );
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
          <ChildFields />
          <Button type="submit" className="primary" disabled={busy}>
            Add child and open journal
          </Button>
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
              <Input required maxLength={60} name="label" defaultValue={member.label} />
            </label>
            <input type="hidden" name="childId" value={child.id} />
            <ChildFields child={child} key={child.id} />
            <Button type="submit" className="primary" disabled={busy}>
              Save settings
            </Button>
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
                  <Input name="email" type="email" required defaultValue={member.invited || ""} />
                </label>
                <Button type="submit" className="primary" disabled={busy}>
                  {member.invited ? "Replace invitation" : "Invite by email"}
                </Button>
                {member.invited && (
                  <Button
                    className="text-button"
                    type="button"
                    disabled={busy}
                    onClick={(e) => void submit("cancel", e.currentTarget.form!)}
                  >
                    Cancel invitation for {member.invited}
                  </Button>
                )}
                {draft && member.invited && (
                  <>
                    <a className="primary" href={draft}>
                      Open email draft
                    </a>
                    <label>
                      Private invitation link
                      <Input readOnly value={link} onFocus={(e) => e.target.select()} />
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
                <Input name="current" type="password" autoComplete="current-password" required />
              </label>
              <label>
                New password
                <Input
                  name="password"
                  type="password"
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                  required
                />
              </label>
              <Button type="submit" className="primary" disabled={busy}>
                Change password and sign out other devices
              </Button>
            </form>
          </details>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </>
  );
}
