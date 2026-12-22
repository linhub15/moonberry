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
  KeyRound,
  ExternalLink,
} from "lucide-react";
import moment from "moment-timezone";
import { useState } from "react";

import { authClient } from "#/lib/auth_client";
import { babyAge, type Child } from "#/lib/child";
import { familyAction } from "#/lib/family-client";
import { formText } from "#/lib/form-text";
import { familyLabels, genderOptions, loginLabels, settingsTitles } from "#/lib/labels";

import { Sheet } from "./controls";
import { TimezoneField } from "./timezone-field";
export type Member = {
  cacheKey?: string;
  user_id: string;
  role: string;
  label: string;
  timezone: string | null;
  children: Child[];
  caregivers: { user_id: string; label: string; role: string }[];
  invite_role: string;
  invited: string | null;
};

function ChildFields({ child, zone }: { child?: Child; zone: string }) {
  const [gender, setGender] = useState(child?.gender === "Other" ? "" : (child?.gender ?? ""));
  return (
    <>
      <label>
        {familyLabels.childName}
        <Input name="child" required maxLength={60} defaultValue={child?.name} autoFocus={!child} />
      </label>
      <label>
        {familyLabels.birthdate}
        <Input
          name="birthdate"
          type="date"
          max={moment.tz(zone).format("YYYY-MM-DD")}
          defaultValue={child?.birthdate ?? ""}
        />
      </label>
      <input type="hidden" name="timezone" value={zone} />
      <input type="hidden" name="gender" value={gender} />
      <div role="group" aria-label={familyLabels.gender}>
        <p className="field-label">{familyLabels.gender}</p>
        <div className="choices gender-options">
          {genderOptions.map(({ value, label }) => (
            <Button
              key={value}
              type="button"
              aria-pressed={gender === value}
              onClick={() => setGender(value)}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
    </>
  );
}

export type SettingsPage = "menu" | "add" | "people" | "account" | "password" | { childId: string };

export function FamilySettings({
  member,
  currentId,
  zone,
  page,
  navigate,
  select,
  update,
  close,
  logout,
}: {
  member: Member;
  currentId: string;
  zone: string;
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
  const parent = owner || member.role === "partner";
  const count = member.caregivers.length;
  const canInvite = owner && count < 4;
  const [selected, setSelected] = useState("");
  const managing = member.caregivers.find((c) => c.user_id === selected && c.role !== "owner");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [role, setRole] = useState(
    member.invite_role === "editor" && member.invited ? "editor" : "viewer",
  );
  function choose(id: string) {
    setSelected(id);
    setConfirmRemove(false);
    setMessage("");
  }
  const title = typeof page === "object" ? familyLabels.profile : settingsTitles[page];
  const inviteLabel = member.invited ? familyLabels.replaceInvite : familyLabels.emailInvite;
  const actionLabel =
    typeof page === "object"
      ? familyLabels.saveProfile
      : {
          menu: null,
          add: familyLabels.openChild,
          people: canInvite && !managing ? inviteLabel : null,
          account: familyLabels.saveAccount,
          password: settingsTitles.password,
        }[page];
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [timezone, setTimezone] = useState(member.timezone ?? "");
  const [accountName, setAccountName] = useState(member.label);
  const [draft, setDraft] = useState("");
  const [link, setLink] = useState("");
  function go(next: SettingsPage) {
    choose("");
    navigate(next);
  }
  type Action =
    | "access"
    | "remove"
    | "account"
    | "editChild"
    | "addChild"
    | "password"
    | "cancel"
    | "invite"
    | "logout";
  async function submit(action: Action, form?: HTMLFormElement) {
    setBusy(true);
    setMessage("");
    await updateFamily(action, form)
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Try again."))
      .finally(() => setBusy(false));
  }

  async function updateFamily(action: Action, form?: HTMLFormElement) {
    const fields = Object.fromEntries(new FormData(form));
    if (action === "logout") {
      await logout();
      return;
    }
    if (action === "password") {
      const result = await authClient.changePassword({
        currentPassword: formText(fields.current),
        newPassword: formText(fields.password),
        revokeOtherSessions: true,
      });
      if (result.error) throw new Error("Check your current password and try again.");
      form?.reset();
      setMessage("Password changed. Other devices were signed out.");
      return;
    }
    const result = await familyAction(action, { ...fields, userId: member.user_id });
    if (action === "access" || action === "remove") {
      update({
        ...member,
        caregivers:
          action === "remove"
            ? member.caregivers.filter((c) => c.user_id !== fields.target)
            : member.caregivers.map((c) =>
                c.user_id === fields.target ? { ...c, role: formText(fields.role) } : c,
              ),
      });
      choose("");
      setMessage(action === "remove" ? "Caregiver removed." : "Access updated.");
      return;
    }
    if (action === "account") {
      setAccountName(result.label);
      update({ ...member, label: result.label, timezone: result.timezone });
      setMessage("Account settings saved.");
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
      invite_role: role,
      invited: action === "invite" ? formText(fields.email).trim().toLowerCase() : null,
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
  }
  return (
    <Sheet
      title={
        <>
          {page !== "menu" && (
            <Button
              className="-ms-stack -me-compact grid size-touch place-items-center rounded-full text-accent hover:bg-accent-soft active:bg-accent-soft"
              aria-label={
                page === "password"
                  ? `Back to ${settingsTitles.account.toLowerCase()}`
                  : `Back to ${settingsTitles.menu.toLowerCase()}`
              }
              data-base-ui-swipe-ignore
              disabled={busy}
              onClick={() => go(page === "password" ? "account" : "menu")}
            >
              <ChevronLeft size={22} />
            </Button>
          )}
          {title}
        </>
      }
      close={close}
      dismissible={page === "menu"}
      footer={
        (actionLabel || message) && (
          <>
            {message && <p role="status">{message}</p>}
            {actionLabel && (
              <Button className="primary" type="submit" form="settings-form" disabled={busy}>
                {actionLabel}
              </Button>
            )}
          </>
        )
      }
    >
      {page === "menu" && (
        <>
          {parent && (
            <>
              {" "}
              <h3 className="mx-tight mt-4.5 mb-1.75 text-detail font-label text-muted select-none">
                {familyLabels.children}
              </h3>
              <div className="settings-list">
                {member.children.map((c) => (
                  <Button key={c.id} onClick={() => go({ childId: c.id })}>
                    <Baby />
                    <span>
                      {c.name}
                      <small>
                        {babyAge(c.birthdate, moment.tz(zone).format("YYYY-MM-DD")) ??
                          familyLabels.addBirthdate}
                        {c.id === currentId ? " · Current journal" : ""}
                      </small>
                    </span>
                    <ChevronRight />
                  </Button>
                ))}
                <Button className="settings-add" onClick={() => go("add")}>
                  <Plus />
                  <span>{familyLabels.addChild}</span>
                </Button>
              </div>
            </>
          )}
          <h3 className="mx-tight mt-4.5 mb-1.75 text-detail font-label text-muted select-none">
            {familyLabels.people}
          </h3>
          <div className="settings-list">
            <Button onClick={() => go("people")}>
              <UsersRound />
              <span>
                {settingsTitles.people}
                <small>
                  {count} of 4 people
                  {member.invited
                    ? " · Invitation pending"
                    : canInvite
                      ? " · Invite a caregiver"
                      : ""}
                </small>
              </span>
              <ChevronRight />
            </Button>
            <Button onClick={() => go("account")}>
              <CircleUserRound />
              <span>
                {settingsTitles.account}
                <small>{member.label} · Name, time zone, password &amp; apps</small>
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
            id="settings-form"
            key={child?.id ?? "add"}
            onSubmit={(e) => {
              e.preventDefault();
              void submit(child ? "editChild" : "addChild", e.currentTarget);
            }}
          >
            {child && <input type="hidden" name="childId" value={child.id} />}
            <ChildFields zone={zone} child={child} />
          </form>
        </>
      )}
      {page === "people" && (
        <>
          <div className="mb-stack">
            <h3>
              {count} of 4 people{count === 4 ? " · Household full" : ""}
            </h3>
            <p className="text-detail text-muted">
              All journals are shared. Editors can add, edit and delete entries.
            </p>
          </div>
          <div className="settings-list">
            {member.caregivers.map((c) => {
              const self = c.user_id === member.user_id;
              const content = (
                <>
                  <CircleUserRound />
                  <span className="wrap-anywhere">
                    {self ? member.label : c.label}
                    {self ? " · You" : ""}
                    <small>
                      {c.role === "owner"
                        ? "Owner · Full access"
                        : c.role === "partner"
                          ? "Parent · Entries and profiles"
                          : c.role === "editor"
                            ? "Editor · Read and write"
                            : "Viewer · Read only"}
                    </small>
                  </span>
                </>
              );
              return owner && !self ? (
                <Button
                  key={c.user_id}
                  disabled={busy}
                  aria-expanded={selected === c.user_id}
                  onClick={() => choose(selected === c.user_id ? "" : c.user_id)}
                >
                  {content}
                  <ChevronRight />
                </Button>
              ) : (
                <div key={c.user_id}>{content}</div>
              );
            })}
          </div>
          {owner && managing && (
            <form
              key={managing.user_id}
              onSubmit={(e) => {
                e.preventDefault();
                void submit(confirmRemove ? "remove" : "access", e.currentTarget);
              }}
            >
              <input type="hidden" name="target" value={managing.user_id} />
              <h3 className="wrap-anywhere">
                {confirmRemove ? "Remove " : "Manage "}
                {managing.label}
                {confirmRemove ? "?" : ""}
              </h3>
              {confirmRemove ? (
                <>
                  <p>
                    They will lose access to all journals and connected apps. Their entries will
                    stay.
                  </p>
                  <Button type="submit" className="danger" disabled={busy}>
                    Confirm removal
                  </Button>
                </>
              ) : (
                <>
                  {managing.role === "partner" && (
                    <p>
                      Changing a parent’s role removes profile access. Only Viewer and Editor can be
                      assigned afterward.
                    </p>
                  )}
                  <label>
                    Journal access
                    <select
                      name="role"
                      required
                      defaultValue={managing.role === "partner" ? "" : managing.role}
                    >
                      <option value="" disabled>
                        Choose access
                      </option>
                      <option value="viewer">Viewer · Read only</option>
                      <option value="editor">Editor · Read and write</option>
                    </select>
                  </label>
                  <Button className="primary" type="submit" disabled={busy}>
                    Save access
                  </Button>
                  <Button
                    type="button"
                    className="danger"
                    disabled={busy}
                    onClick={() => setConfirmRemove(true)}
                  >
                    Remove caregiver
                  </Button>
                </>
              )}
              <Button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => choose("")}
              >
                Cancel
              </Button>
            </form>
          )}
          {canInvite && !managing && (
            <form
              id="settings-form"
              onSubmit={(e) => {
                e.preventDefault();
                void submit("invite", e.currentTarget);
              }}
            >
              <h3>{member.invited ? familyLabels.pending : familyLabels.invite}</h3>
              <p className="text-meta text-muted">
                One invite at a time, valid for 24 hours.{" "}
                {member.invited && "Replacing this invitation cancels the previous link."}
              </p>
              <label>
                Journal access
                <select name="role" value={role} onChange={(e) => setRole(e.target.value)}>
                  <option value="viewer">Viewer · Read only</option>
                  <option value="editor">Editor · Read and write</option>
                </select>
              </label>
              <label>
                {familyLabels.parentEmail}
                <Input name="email" type="email" required defaultValue={member.invited || ""} />
              </label>
              {member.invited && (
                <Button
                  className="text-button wrap-anywhere whitespace-normal"
                  type="button"
                  disabled={busy}
                  onClick={(e) => void submit("cancel", e.currentTarget.form!)}
                >
                  Cancel {member.invite_role} invitation for {member.invited}
                </Button>
              )}
              {draft && member.invited && (
                <>
                  <a className="primary" href={draft}>
                    {familyLabels.draft}
                  </a>
                  <label>
                    {familyLabels.privateLink}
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
            id="settings-form"
            onSubmit={(e) => {
              e.preventDefault();
              void submit("account", e.currentTarget);
            }}
          >
            <label>
              {familyLabels.yourName}
              <Input
                name="label"
                required
                maxLength={60}
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
              />
              <small>Shown on new entries for every child.</small>
            </label>
            <TimezoneField value={timezone} change={setTimezone} />
          </form>

          <div className="settings-list">
            <Button onClick={() => go("password")}>
              <KeyRound />
              <span>{settingsTitles.password}</span>
              <ChevronRight />
            </Button>
            <a href="/connections">
              <ExternalLink />
              <span>{familyLabels.apps}</span>
              <ChevronRight />
            </a>
            <Button className="danger" disabled={busy} onClick={() => void submit("logout")}>
              <LogOut />
              <span>{familyLabels.signOut}</span>
            </Button>
          </div>
        </>
      )}
      {page === "password" && (
        <>
          <p>Changing your password signs you out on other devices.</p>
          <form
            id="settings-form"
            onSubmit={(e) => {
              e.preventDefault();
              void submit("password", e.currentTarget);
            }}
          >
            <label>
              {familyLabels.currentPassword}
              <Input name="current" type="password" autoComplete="current-password" required />
            </label>
            <label>
              {loginLabels.newPassword}
              <Input
                name="password"
                type="password"
                minLength={12}
                maxLength={128}
                autoComplete="new-password"
                required
              />
            </label>
          </form>
        </>
      )}
    </Sheet>
  );
}
