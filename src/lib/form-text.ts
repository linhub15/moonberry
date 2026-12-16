export function formText(value: FormDataEntryValue | null | undefined) {
  return typeof value === "string" ? value : "";
}
