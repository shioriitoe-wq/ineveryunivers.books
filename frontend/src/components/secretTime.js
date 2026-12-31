export function getPragueMinutes(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Prague",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}

// The end is exclusive. An end value of 1440 means midnight at the end of the day.
export function isSecretAvailable(startMinute, endMinute, date = new Date()) {
  const current = getPragueMinutes(date);
  if (endMinute <= 1440 && startMinute < endMinute) {
    return current >= startMinute && current < endMinute;
  }
  return current >= startMinute || current < (endMinute - 1440);
}
