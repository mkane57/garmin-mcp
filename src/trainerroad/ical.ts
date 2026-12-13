/** Minimal iCalendar (RFC 5545) reader for TrainerRoad's calendar export feed. */

export interface CalendarEvent {
  /** Local calendar date of the event (YYYY-MM-DD). */
  date: string;
  /** Start time when the event has one (ISO 8601); all-day events have none. */
  start?: string;
  title: string;
  description?: string;
  uid?: string;
}

/** Undo line folding: a line starting with a space or tab continues the previous one. */
function unfold(ics: string): string[] {
  return ics.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "").split("\n");
}

function unescape(value: string): string {
  return value.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1").trim();
}

/** Parse a DTSTART value into a calendar date and, for timed events, an ISO start. */
function parseStart(params: string, value: string, timeZone: string): { date: string; start?: string } | null {
  const m = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  const date = `${y}-${mo}-${d}`;
  if (h === undefined || /VALUE=DATE(?!-)/i.test(params)) return { date };
  if (!z) return { date, start: `${date}T${h}:${mi}:${s}` };
  // UTC time: the calendar date is the one in the user's time zone.
  const instant = new Date(`${date}T${h}:${mi}:${s}Z`);
  const local = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    instant,
  );
  return { date: local, start: instant.toISOString() };
}

export function parseCalendar(ics: string, timeZone = "UTC"): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  let current: Record<string, { params: string; value: string }> | null = null;

  for (const line of unfold(ics)) {
    if (line === "BEGIN:VEVENT") {
      current = {};
      continue;
    }
    if (line === "END:VEVENT") {
      if (current?.DTSTART) {
        const when = parseStart(current.DTSTART.params, current.DTSTART.value, timeZone);
        if (when) {
          events.push({
            ...when,
            title: unescape(current.SUMMARY?.value ?? "(untitled)"),
            description: current.DESCRIPTION ? unescape(current.DESCRIPTION.value) || undefined : undefined,
            uid: current.UID?.value,
          });
        }
      }
      current = null;
      continue;
    }
    if (!current) continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const [name, ...params] = line.slice(0, colon).split(";");
    current[(name ?? "").toUpperCase()] = { params: params.join(";"), value: line.slice(colon + 1) };
  }

  return events.sort((a, b) => (a.start ?? a.date).localeCompare(b.start ?? b.date));
}
