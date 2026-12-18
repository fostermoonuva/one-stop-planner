import type { CalEvent } from "../app/App";

export interface ExternalCalendarFeed {
  id: string;
  label: string;
  url?: string; // optional when uploaded as a static .ics file
  color: string;
  lastSyncedAt?: string;
}

const EXTERNAL_EVENTS_CACHE_KEY = "osp_external_ics_events_v1";

function unfoldIcsLines(raw: string): string[] {
  const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  const unfolded: string[] = [];
  for (const line of lines) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += line.slice(1);
    } else {
      unfolded.push(line);
    }
  }
  return unfolded;
}

function unescapeIcsText(val: string): string {
  return val
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

function parseIcsDateValue(rawVal: string, params: string): {
  dateStr: string;
  timeStr: string;
  allDay: boolean;
} | null {
  const val = rawVal.trim();
  const isDateOnly = /VALUE=DATE\b/i.test(params) || /^\d{8}$/.test(val);

  if (isDateOnly) {
    const m = val.match(/^(\d{4})(\d{2})(\d{2})/);
    if (!m) return null;
    return {
      dateStr: `${m[1]}-${m[2]}-${m[3]}`,
      timeStr: "",
      allDay: true,
    };
  }

  // Date-time (e.g. 20261218T143000Z or 20261218T143000)
  const m = val.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/i);
  if (!m) return null;

  if (m[7]) {
    // UTC timestamp -> convert to local date/time
    const dt = new Date(
      Date.UTC(
        Number(m[1]),
        Number(m[2]) - 1,
        Number(m[3]),
        Number(m[4]),
        Number(m[5]),
        Number(m[6] || "0")
      )
    );
    const y = dt.getFullYear();
    const mo = String(dt.getMonth() + 1).padStart(2, "0");
    const d = String(dt.getDate()).padStart(2, "0");
    const h = String(dt.getHours()).padStart(2, "0");
    const mi = String(dt.getMinutes()).padStart(2, "0");
    return { dateStr: `${y}-${mo}-${d}`, timeStr: `${h}:${mi}`, allDay: false };
  }

  return {
    dateStr: `${m[1]}-${m[2]}-${m[3]}`,
    timeStr: `${m[4]}:${m[5]}`,
    allDay: false,
  };
}

function minusOneDay(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d, 0, 0, 0, 0);
  dt.setDate(dt.getDate() - 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

export function parseIcsTextToEvents(
  rawIcs: string,
  feed: ExternalCalendarFeed
): CalEvent[] {
  const lines = unfoldIcsLines(rawIcs);
  const events: CalEvent[] = [];

  let inEvent = false;
  let uidVal = "";
  let summary = "";
  let location = "";
  let description = "";
  let dtStart: { dateStr: string; timeStr: string; allDay: boolean } | null = null;
  let dtEnd: { dateStr: string; timeStr: string; allDay: boolean } | null = null;

  const flush = () => {
    if (!dtStart) return;
    const id = `ext-${feed.id}-${uidVal || `${dtStart.dateStr}-${events.length}`}`;
    let endDate = dtEnd?.dateStr || dtStart.dateStr;
    if (dtStart.allDay && dtEnd?.allDay && endDate > dtStart.dateStr) {
      // RFC 5545 all-day DTEND is exclusive
      endDate = minusOneDay(endDate);
    }
    if (endDate < dtStart.dateStr) endDate = dtStart.dateStr;

    const endTime = dtStart.allDay
      ? ""
      : dtEnd?.timeStr || dtStart.timeStr;

    events.push({
      id,
      title: summary || "External Event",
      startDate: dtStart.dateStr,
      endDate,
      startTime: dtStart.timeStr,
      endTime,
      allDay: dtStart.allDay,
      groupId: null,
      location: location || undefined,
      notes: description || "",
      repeatDays: [],
      isExternal: true,
      externalFeedId: feed.id,
      externalFeedLabel: feed.label,
      externalColor: feed.color,
    });
  };

  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      inEvent = true;
      uidVal = "";
      summary = "";
      location = "";
      description = "";
      dtStart = null;
      dtEnd = null;
      continue;
    }
    if (line === "END:VEVENT") {
      if (inEvent) flush();
      inEvent = false;
      continue;
    }
    if (!inEvent) continue;

    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;
    const left = line.slice(0, colonIdx);
    const value = line.slice(colonIdx + 1);
    const semiIdx = left.indexOf(";");
    const propName = (semiIdx === -1 ? left : left.slice(0, semiIdx)).toUpperCase();
    const params = semiIdx === -1 ? "" : left.slice(semiIdx + 1);

    if (propName === "UID") uidVal = value.trim();
    else if (propName === "SUMMARY") summary = unescapeIcsText(value);
    else if (propName === "LOCATION") location = unescapeIcsText(value);
    else if (propName === "DESCRIPTION") description = unescapeIcsText(value);
    else if (propName === "DTSTART") dtStart = parseIcsDateValue(value, params);
    else if (propName === "DTEND") dtEnd = parseIcsDateValue(value, params);
  }

  return events;
}

export async function fetchExternalCalendarFeed(
  feed: ExternalCalendarFeed
): Promise<CalEvent[]> {
  if (!feed.url) return [];
  const proxyUrl = `/api/ics-proxy?url=${encodeURIComponent(feed.url)}`;
  const res = await fetch(proxyUrl);
  if (!res.ok) {
    throw new Error(`Sync failed (${res.status})`);
  }
  const text = await res.text();
  return parseIcsTextToEvents(text, feed);
}

export function readCachedExternalEvents(): CalEvent[] {
  try {
    const raw = localStorage.getItem(EXTERNAL_EVENTS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CalEvent[]) : [];
  } catch {
    return [];
  }
}

export function writeCachedExternalEvents(events: CalEvent[]): void {
  try {
    localStorage.setItem(EXTERNAL_EVENTS_CACHE_KEY, JSON.stringify(events));
  } catch {
    /* quota */
  }
}
