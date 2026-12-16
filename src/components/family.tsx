import { Button } from "@base-ui/react/button";
import { Combobox } from "@base-ui/react/combobox";
import { Input } from "@base-ui/react/input";
import {
  Baby,
  ChevronDown,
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
export type Member = {
  user_id: string;
  role: string;
  label: string;
  timezone: string | null;
  children: Child[];
  owner: string;
  partner: string | null;
  invited: string | null;
};

function TimezoneField({ value, change }: { value: string; change: (zone: string) => void }) {
  const [zones] = useState(() => {
    const names = Intl.supportedValuesOf?.("timeZone") ?? moment.tz.names();
    return [
      "",
      ...new Set([
        "UTC",
        ...names.filter((name) => moment.tz.zone(name)),
        ...(value ? [value] : []),
      ]),
    ];
  });
  const label = (name: string) =>
    name
      ? name.replaceAll("_", " ")
      : `Device (${Intl.DateTimeFormat().resolvedOptions().timeZone})`;
  return (
    <div className="timezone-field">
      <input type="hidden" name="timezone" value={value} />
      <Combobox.Root
        items={zones}
        value={value}
        onValueChange={(v) => change(v ?? "")}
        itemToStringLabel={label}
      >
        <Combobox.Label className="field-label">{familyLabels.timeZone}</Combobox.Label>
        <Combobox.Trigger className="dropdown">
          <span>{label(value)}</span>
          <ChevronDown size={17} />
        </Combobox.Trigger>
        <Combobox.Portal>
          <Combobox.Positioner className="options zone-options" sideOffset={5}>
            <Combobox.Popup>
              <Combobox.Input
                aria-label={familyLabels.findZone}
                placeholder={familyLabels.searchZone}
              />
              <Combobox.Empty>{familyLabels.noZone}</Combobox.Empty>
              <Combobox.List>
                {(name: string) => (
                  <Combobox.Item key={name} value={name}>
                    {label(name)}
                  </Combobox.Item>
                )}
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
      <small>Applies to your journal on all your devices.</small>
    </div>
  );
}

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
  const people = member.partner
    ? "2 caregivers"
    : member.invited
      ? familyLabels.pending
      : "1 caregiver";
  const title = typeof page === "object" ? familyLabels.profile : settingsTitles[page];
  const inviteLabel = member.invited ? familyLabels.replaceInvite : familyLabels.emailInvite;
  const actionLabel =
    typeof page === "object"
      ? familyLabels.saveProfile
      : {
          menu: null,
          add: familyLabels.openChild,
          people: owner && !member.partner ? inviteLabel : null,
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
    setMessage("");
    navigate(next);
  }
  type Action = "account" | "editChild" | "addChild" | "password" | "cancel" | "invite" | "logout";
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
              className="settings-back"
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
          <h3 className="settings-label">{familyLabels.children}</h3>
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
          <h3 className="settings-label">{familyLabels.people}</h3>
          <div className="settings-list">
            <Button onClick={() => go("people")}>
              <UsersRound />
              <span>
                {settingsTitles.people}
                <small>
                  {people}
                  {owner && !member.partner && !member.invited ? ` · ${familyLabels.invite}` : ""}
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
              id="settings-form"
              onSubmit={(e) => {
                e.preventDefault();
                void submit("invite", e.currentTarget);
              }}
            >
              <h3>{member.invited ? familyLabels.pending : familyLabels.invite}</h3>
              <p className="small">Each link works once and expires in 24 hours.</p>
              <label>
                {familyLabels.parentEmail}
                <Input name="email" type="email" required defaultValue={member.invited || ""} />
              </label>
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
