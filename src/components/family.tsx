import { Button } from "@base-ui/react/button";
import { Input } from "@base-ui/react/input";
import {
  Baby,
  ChevronLeft,
  ChevronRight,
  CircleUserRound,
  Plus,
  UsersRound,
  LogOut,
  ExternalLink,
} from "lucide-react";
import moment from "moment-timezone";
import { useState } from "react";

import { authClient } from "#/lib/auth_client";
import { babyAge, genders, type Child } from "#/lib/child";

import { Sheet } from "./controls";
export type Member = {
  user_id: string;
  role: string;
  label: string;
  children: Child[];
  owner: string;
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

export type SettingsPage = "menu" | "add" | "people" | "account" | { childId: string };

export function FamilySettings({
  member,
  currentId,
  page,
  navigate,
  select,
  update,
  close,
  logout,
}: {
  member: Member;
  currentId: string;
  page: SettingsPage;
  navigate: (page: SettingsPage) => void;
  select: (id: string) => void;
  update: (member: Member) => void;
  close: () => void;
  logout: () => Promise<void>;
}) {
  const { data: session } = authClient.useSession();
  const child =
    typeof page === "object" ? member.children.find((c) => c.id === page.childId) : undefined;
  const owner = member.role === "owner";
  const people = member.partner
    ? "2 caregivers"
    : member.invited
      ? "Invitation pending"
      : "1 caregiver";
  const title =
    typeof page === "object"
      ? "Child profile"
      : { menu: "Settings", add: "Add a child", people: "Household", account: "My account" }[page];
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [draft, setDraft] = useState("");
  const [link, setLink] = useState("");
  function go(next: SettingsPage) {
    setMessage("");
    navigate(next);
  }
  async function submit(
    action: "account" | "editChild" | "addChild" | "password" | "cancel" | "invite" | "logout",
    form?: HTMLFormElement,
  ) {
    setBusy(true);
    setMessage("");
    const fields = Object.fromEntries(new FormData(form));
    try {
      if (action === "logout") {
        await logout();
        return;
      }
      if (action === "password") {
        const result = await authClient.changePassword({
          currentPassword: String(fields.current),
          newPassword: String(fields.password),
          revokeOtherSessions: true,
        });
        if (result.error) throw new Error("Check your current password and try again.");
        form?.reset();
        setMessage("Password changed. Other devices were signed out.");
        return;
      }
      const result = await familyAction(action, { ...fields, userId: member.user_id });
      if (action === "account") {
        update({ ...member, label: result.label });
        setMessage("Name saved for new entries.");
        return;
      }
      if (action === "editChild" || action === "addChild") {
        update({
          ...member,
          children:
            action === "addChild"
              ? [...member.children, result.child]
              : member.children.map((c) => (c.id === result.child.id ? result.child : c)),
        });
        if (action === "addChild") select(result.child.id);
        close();
        return;
      }
      update({
        ...member,
        invited: action === "invite" ? String(fields.email).trim().toLowerCase() : null,
      });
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
    <Sheet
      title={
        <>
          {page !== "menu" && (
            <Button
              className="settings-back"
              aria-label="Back to settings"
              disabled={busy}
              onClick={() => go("menu")}
            >
              <ChevronLeft size={22} />
            </Button>
          )}
          {title}
        </>
      }
      close={close}
      dismissible={page === "menu"}
    >
      {page === "menu" && (
        <>
          <h3 className="settings-label">Children</h3>
          <div className="settings-list">
            {member.children.map((c) => (
              <Button key={c.id} onClick={() => go({ childId: c.id })}>
                <Baby />
                <span>
                  {c.name}
                  <small>
                    {babyAge(c.birthdate, moment().format("YYYY-MM-DD")) ?? "Add birthdate"}
                    {c.id === currentId ? " · Current journal" : ""}
                  </small>
                </span>
                <ChevronRight />
              </Button>
            ))}
            <Button className="settings-add" onClick={() => go("add")}>
              <Plus />
              <span>Add child</span>
            </Button>
          </div>
          <h3 className="settings-label">People &amp; account</h3>
          <div className="settings-list">
            <Button onClick={() => go("people")}>
              <UsersRound />
              <span>
                Household
                <small>
                  {people}
                  {owner && !member.partner && !member.invited ? " · Invite a parent" : ""}
                </small>
              </span>
              <ChevronRight />
            </Button>
            <Button onClick={() => go("account")}>
              <CircleUserRound />
              <span>
                My account<small>{member.label} · Name, password &amp; apps</small>
              </span>
              <ChevronRight />
            </Button>
          </div>
        </>
      )}
      {(child || page === "add") && (
        <>
          <p>
            {child
              ? "Changes are visible to everyone in your household."
              : "Each child has a separate journal shared with your household."}
          </p>
          <form
            key={child?.id ?? "add"}
            onSubmit={(e) => {
              e.preventDefault();
              void submit(child ? "editChild" : "addChild", e.currentTarget);
            }}
          >
            {child && <input type="hidden" name="childId" value={child.id} />}
            <ChildFields child={child} />
            <Button className="primary" type="submit" disabled={busy}>
              {child ? "Save profile" : "Add child and open journal"}
            </Button>
          </form>
        </>
      )}
      {page === "people" && (
        <>
          <p>
            Both caregivers can view and edit every journal, including children added later. The
            owner manages invitations.
          </p>
          <div className="settings-list">
            <div>
              <CircleUserRound />
              <span>
                {owner ? member.label : member.owner}
                <small>Owner{owner ? " · You" : ""}</small>
              </span>
            </div>
            {member.partner && (
              <div>
                <CircleUserRound />
                <span>
                  {owner ? member.partner : member.label}
                  <small>Parent{!owner ? " · You" : ""}</small>
                </span>
              </div>
            )}
          </div>
          {owner && !member.partner && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submit("invite", e.currentTarget);
              }}
            >
              <h3>{member.invited ? "Invitation pending" : "Invite a parent"}</h3>
              <p className="small">Each link works once and expires in 24 hours.</p>
              <label>
                Parent's email
                <Input name="email" type="email" required defaultValue={member.invited || ""} />
              </label>
              <Button type="submit" className="primary" disabled={busy}>
                {member.invited ? "Replace invitation" : "Invite by email"}
              </Button>
              {member.invited && (
                <Button
                  className="text-button cancel-invite"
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
          )}
        </>
      )}
      {page === "account" && (
        <>
          <p>{session?.user.email}</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit("account", e.currentTarget);
            }}
          >
            <label>
              Your name
              <Input name="label" required maxLength={60} defaultValue={member.label} />
              <small>Shown on new entries for every child.</small>
            </label>
            <Button className="primary" type="submit" disabled={busy}>
              Save name
            </Button>
          </form>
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
          <div className="settings-list">
            <a href="/connections">
              <ExternalLink />
              <span>Connected apps</span>
              <ChevronRight />
            </a>
            <Button className="danger" disabled={busy} onClick={() => void submit("logout")}>
              <LogOut />
              <span>Sign out of this device</span>
            </Button>
          </div>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </Sheet>
  );
}
