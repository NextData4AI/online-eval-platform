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

export function conversationClock({ country, sourceRow }: Location, selection = "") {
  // Read retained spreadsheet fields so previously imported records work without a migration.
  const fields = new Map(
    Object.entries(sourceRow ?? {}).map(
      ([key, value]) =>
        [key.toLowerCase().replace(/[\s_-]/g, ""), String(value ?? "").trim()] as const,
    ),
  );
  for (const key of [
    "用户时区",
    "usertimezone",
    "时区",
    "timezone",
    "电站时区",
    "planttimezone",
    "stationtimezone",
  ]) {
    const zone = fields.get(key);
    if (!zone) continue;
    const format = zoneFormatter(zone);
    if (format) return { zone, format, choices: [] };
  }
  const region = country.trim().toUpperCase();
  const code = countryCodes.get(region) ?? region;
  const zones = countryZones[code] ?? [];
  // Berlin and Büsingen observe the same civil time for modern German records.
  const choices = zones.length > 1 && code !== "DE" ? zones : [];
  const zone = choices.length ? (choices.includes(selection) ? selection : "") : (zones[0] ?? "");
  return { zone, format: zoneFormatter(zone), choices };
}

// Only match an offset-qualified timestamp at the start of a transcript marker.
const logStamp =
  /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})\s*(?:UTC|GMT)\s*([+-])(\d{1,2})(?::?(\d{2}))?(?=\s*\||\s*$)/i;

export function localizeLogMeta(meta: string, format: ReturnType<typeof zoneFormatter>) {
  const match = logStamp.exec(meta);
  if (!match) return meta;
  const [stamp, date, time, sign, hours, minutes] = match;
  const offset = offsetMinutes(sign!, hours!, minutes);
  const iso = `${date}T${time}`;
  const wall = Date.parse(iso + "Z");
  if (
    offset === undefined ||
    !Number.isFinite(wall) ||
    new Date(wall).toISOString().slice(0, 19) !== iso
  )
    return meta;
  const display = format ? format(wall - offset * 60000) : stamp + "（原日志时间）";
  return display + meta.slice(stamp!.length);
}
