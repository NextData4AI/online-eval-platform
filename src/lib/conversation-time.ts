import { countryZones } from "./country-zones";
import type { EvalRecord } from "./eval-types";

type Location = Pick<EvalRecord, "sourceRow" | "country">;

const countryCodes = new Map<string, string>([["UK", "GB"]]);
for (const locale of ["zh-CN", "en"]) {
  const names = new Intl.DisplayNames(locale, { type: "region" });
  for (const code of Object.keys(countryZones)) {
    const name = names.of(code);
    if (name) countryCodes.set(name.toUpperCase(), code);
  }
}

function offsetMinutes(sign: string, hours: string, minutes = "0") {
  const h = Number(hours);
  const m = Number(minutes);
  if (h > 14 || m > 59 || (h === 14 && m !== 0)) return undefined;
  return (sign === "-" ? -1 : 1) * (h * 60 + m);
}

function formatOffset(minutes: number) {
  const n = Math.abs(minutes);
  return `UTC${minutes < 0 ? "-" : "+"}${Math.floor(n / 60)}${n % 60 ? ":" + String(n % 60).padStart(2, "0") : ""}`;
}

function zoneFormatter(zone: string) {
  const fixed = /^(?:UTC|GMT)?([+-])(\d{1,2})(?::?(\d{2}))?$/i.exec(zone);
  if (fixed) {
    const offset = offsetMinutes(fixed[1]!, fixed[2]!, fixed[3]);
    if (offset === undefined) return;
    return (instant: number) =>
      new Date(instant + offset * 60000).toISOString().slice(0, 19).replace("T", " ") +
      " " +
      formatOffset(offset);
  }
  // Reject ambiguous abbreviations such as CST. Never use the reviewer's browser zone.
  if (!zone.includes("/") && !/^(UTC|GMT)$/i.test(zone)) return;
  try {
    const formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
      timeZoneName: "shortOffset",
    });
    return (instant: number) => {
      const p = Object.fromEntries(
        formatter.formatToParts(instant).map(({ type, value }) => [type, value]),
      );
      const offset = p["timeZoneName"]!.replace(/^GMT$/, "UTC+0").replace(/^GMT/, "UTC");
      return `${p["year"]}-${p["month"]}-${p["day"]} ${p["hour"]}:${p["minute"]}:${p["second"]} ${offset}`;
    };
  } catch {
    return undefined;
  }
}

// zone.tab is geographical, so the first entry is not always a representative city.
// These are estimates only when the export does not identify a specific station zone.
const representativeZones: Record<string, string> = {
  AU: "Australia/Sydney",
  BR: "America/Sao_Paulo",
  CA: "America/Toronto",
  RU: "Europe/Moscow",
  UA: "Europe/Kyiv",
};

export function conversationClock({ country, sourceRow }: Location) {
  // Read retained spreadsheet fields so previously imported records work without a migration.
  const fields = new Map(
    Object.entries(sourceRow ?? {}).map(
      ([key, value]) =>
        [key.toLowerCase().replace(/[\s_-]/g, ""), String(value ?? "").trim()] as const,
    ),
  );
  for (const key of [
    "电站时区",
    "电站所在时区",
    "站点时区",
    "planttimezone",
    "stationtimezone",
    "sitetimezone",
    "planttimezoneid",
    "stationtimezoneid",
    "sitetimezoneid",
    "时区",
    "timezone",
  ]) {
    const zone = fields.get(key);
    if (!zone) continue;
    const format = zoneFormatter(zone);
    if (format) return { zone, format, estimated: false };
  }
  const region = country.trim().toUpperCase();
  const code = countryCodes.get(region) ?? region;
  const zones = countryZones[code] ?? [];
  const city = (fields.get("电站城市") || fields.get("plantcity") || fields.get("stationcity"))
    ?.toLowerCase()
    .replace(/\s+/g, "_");
  const localZone = zones.find((name) => name.split("/").at(-1)?.toLowerCase() === city);
  const zone = localZone ?? representativeZones[code] ?? zones[0] ?? "";
  // Berlin and Büsingen observe the same civil time for modern German records.
  const estimated = !localZone && zones.length > 1 && code !== "DE";
  return { zone, format: zoneFormatter(zone), estimated };
}

// Read the retained log column, never a scoring timestamp or a time mentioned in a reply.
const timeHeader =
  /^(?:当前问答时间|当前对话时间|对话时间|问答时间|提问时间|conversationtime|questiontime)(?:[(（]((?:UTC|GMT)(?:[+-]\d{1,2}(?::?\d{2})?)?)[)）])?$/i;
const timestamp =
  /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|(?:UTC|GMT)?\s*[+-]\d{1,2}(?::?\d{2})?|UTC|GMT)?$/i;

export function currentLogStamp({ sourceRow }: Location) {
  for (const [key, value] of Object.entries(sourceRow ?? {})) {
    const header = timeHeader.exec(key.replace(/[\s_]/g, ""));
    if (!header || !value) continue;
    const raw = value instanceof Date ? value.toISOString() : String(value).trim();
    const parts = timestamp.exec(raw);
    if (!parts) continue;
    const [, year, month, day, hour, minute, second = "00", suffix] = parts;
    // The dialogue export uses UTC+8 unless the value or the column gives another offset.
    const offset = (suffix || header[1] || "UTC+8").replace(/\s/g, "").toUpperCase();
    const zone = /^(Z|UTC|GMT)$/.test(offset) ? "UTC+0" : offset.replace(/^([+-])/, "UTC$1");
    const date = `${year}-${month!.padStart(2, "0")}-${day!.padStart(2, "0")}`;
    const stamp = `${date} ${hour!.padStart(2, "0")}:${minute}:${second} ${zone}`;
    if (parseLogStamp(stamp)) return stamp;
  }
  return undefined;
}

// Only match an offset-qualified timestamp at the start of a transcript marker.
const logStamp =
  /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.\d+)?\s*(?:Z|(?:UTC|GMT)?\s*([+-])(\d{1,2})(?::?(\d{2}))?)(?=\s*\||\s*$)/i;

export function parseLogStamp(meta: string) {
  const match = logStamp.exec(meta);
  if (!match) return;
  const [stamp, date, time, sign, hours, minutes] = match;
  const offset = sign ? offsetMinutes(sign, hours!, minutes) : 0;
  const iso = `${date}T${time}`;
  const wall = Date.parse(iso + "Z");
  if (
    offset === undefined ||
    !Number.isFinite(wall) ||
    new Date(wall).toISOString().slice(0, 19) !== iso
  )
    return;
  return { stamp, instant: wall - offset * 60000 };
}

export function localizeLogMeta(meta: string, format: ReturnType<typeof zoneFormatter>) {
  const parsed = parseLogStamp(meta);
  if (!parsed) return meta;
  const display = format ? format(parsed.instant) : parsed.stamp + "（原日志时间）";
  return display + meta.slice(parsed.stamp.length);
}

export function conversationHeaderDate(record: Location & Pick<EvalRecord, "date">) {
  const stamp = currentLogStamp(record);
  if (!stamp) return record.date;
  const { format } = conversationClock(record);
  return format ? localizeLogMeta(stamp, format).slice(0, 10) : undefined;
}
