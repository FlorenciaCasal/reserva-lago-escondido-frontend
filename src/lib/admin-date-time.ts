const adminDateTime = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Buenos_Aires",
  day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

/** Backend timestamps are Instants (ISO strings with an offset); date-only editorial fields stay separate. */
export function formatAdminDateTime(value?: string | null): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return `${adminDateTime.format(date)} hs`;
}
