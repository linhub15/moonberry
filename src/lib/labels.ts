export const entryContent = {
  food: { label: "Food", icon: "Milk" },
  diaper: { label: "Diaper", icon: "Baby" },
  weight: { label: "Weight", icon: "Scale" },
  height: { label: "Height", icon: "Ruler" },
  sleep: { label: "Sleep", icon: "MoonStar" },
  note: { label: "Note", icon: "NotebookPen" },
  activity: { label: "Activity", icon: "ToyBrick" },
} as const;

export type Kind = keyof typeof entryContent;
export const kinds = Object.keys(entryContent) as Kind[];

export const bottleLabel = "Bottle";
export const feedTypes = {
  breast: "Breast milk",
  formula: "Formula",
  nursing: "Nursing",
  solids: "Solids",
  bottle: `${bottleLabel} (unspecified)`,
} as const;
export const diaperTypes = {
  wet: "Pee",
  dirty: "Poo",
  mixed: "Pee + poo",
  dry: "Dry",
} as const;

export const snapshotWindows = [
  { days: 1, label: "24H", description: "Last 24 hours" },
  { days: 7, label: "1W", description: "Last 7 days" },
  { days: 30, label: "1M", description: "Last 30 days" },
] as const;

export const navigation = {
  main: "Main navigation",
  home: "Home",
  trends: "Trends",
  timeline: "Timeline",
  addEntry: "Add entry",
  chooseChild: "Choose a child",
  install: "Install",
  installApp: "Install app",
  installTitle: "Install Moonberry",
  close: "Close",
  dismiss: "Dismiss message",
} as const;

export const homeLabels = {
  timeframe: "Summary timeframe",
  sinceBirth: "Since birth",
  measurement: "Latest measurement",
  ageGuide: "Age guide",
  wokeUp: "Woke up",
  fellAsleep: "Fell asleep",
  noneLogged: "None logged",
  measurements: "Latest measurements",
  noVolume: "No volume",
} as const;

export const timelineLabels = {
  category: "Category",
  allEntries: "All entries",
  filters: "Filters",
  filtered: "Filtered",
  filterMenu: "Search, filters and export",
  clear: "Clear",
  reset: "Reset",
  search: "Search entries",
  loggedBy: "Logged by",
  everyone: "Everyone",
  from: "From",
  through: "Through",
  sleepDetails: `${entryContent.sleep.label} details`,
  estimated: "Estimated wake-ups",
  incomplete: "Unknown wake-ups",
  exportCsv: "Export CSV",
  more: "Show more entries",
  empty: "No entries here yet",
  pending: "Pending",
  today: "Today",
  yesterday: "Yesterday",
} as const;

export const editorLabels = {
  edit: "Edit",
  log: "Log",
  save: "Save entry",
  saving: "Saving…",
  syncing: "Syncing…",
  delete: "Delete entry",
  history: "Entry history",
  details: "Notes, title & tags",
  notes: "Notes",
  tags: "Tags",
  side: "Side",
  unit: "Unit",
  milkAmount: "Milk amount",
  feedingType: "Feeding type",
  diaperType: `${entryContent.diaper.label} type`,
  fedAsleep: "Fed while asleep",
  birthWeight: "Use as birth weight",
  startSleep: "Fell asleep at",
  start: "Happened at",
  endSleep: "Woke up at",
  end: "Ended at",
  includeWake: "Include wake-up time",
  includeEnd: "Record an end time",
  meal: "Food or meal",
  title: "Title / activity",
  notRecorded: "Not recorded",
} as const;

export const settingsTitles = {
  menu: "Settings",
  add: "Add a child",
  people: "Household",
  account: "My account",
  password: "Change password",
} as const;

export const familyLabels = {
  profile: "Child profile",
  children: "Children",
  addChild: "Add child",
  saveProfile: "Save profile",
  saveAccount: "Save changes",
  openChild: "Add child and open journal",
  childName: "Child's name",
  birthdate: "Birthdate",
  gender: "Gender",
  people: "People & account",
  apps: "Connected apps",
  signOut: "Sign out of this device",
  invite: "Invite a caregiver",
  pending: "Invitation pending",
  replaceInvite: "Replace invitation",
  emailInvite: "Invite by email",
  timeZone: "Time zone",
  findZone: "Find a time zone",
  searchZone: "Search by city",
  noZone: "No matching time zone",
  addBirthdate: "Add birthdate",
  parentEmail: "Caregiver's email",
  draft: "Open email draft",
  privateLink: "Private invitation link",
  yourName: "Your name",
  currentPassword: "Current password",
} as const;

export const loginLabels = {
  choosePassword: "Choose a password",
  setPassword: "Set your password",
  join: "Join your household",
  invitedEmail: "Invited email",
  email: "Email",
  username: "Username",
  identifier: "Email or username",
  password: "Password",
  newPassword: "New password",
  wait: "Please wait…",
  sendLink: "Email me a link",
  savePassword: "Save password",
  create: "Create account",
  signIn: "Sign in",
  back: "Back to sign in",
  reset: "Set or reset password",
} as const;

export const trendLabels = {
  feeding: "Feeding",
  diapers: "Diapers",
  ending: "Ending",
  now: "Now",
  showLess: "Show less",
  milkFeeds: "Milk feeds",
  growth: "Growth",
  lastDay: "Last 24h",
} as const;

export const trendHeaders = {
  food: ["Feeds", "Milk", "Avg (mL/h)"],
  sleep: ["Asleep", "Longest", "Wakes"],
  diaper: [trendLabels.diapers, diaperTypes.wet, diaperTypes.dirty],
} as const;

export function diaperCounts({ pee, poo }: { pee: number; poo: number }) {
  return `${pee} ${diaperTypes.wet.toLowerCase()} · ${poo} ${diaperTypes.dirty.toLowerCase()}`;
}

export const genderOptions = [
  { value: "Boy", label: "Male" },
  { value: "Girl", label: "Female" },
  { value: "", label: "Unspecified" },
] as const;
