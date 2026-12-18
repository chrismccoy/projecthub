const formatDate = (date, month = "long") =>
  new Date(date).toLocaleDateString("en-US", {
    year: "numeric",
    month,
    day: "numeric",
    timeZone: "UTC",
  });

const isIsoDay = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
};

const todayIso = (now = new Date()) => now.toISOString().slice(0, 10);

const isoDate = (value) => {
  if (typeof value !== "string") return "";
  const day = value.slice(0, 10);
  return isIsoDay(day) ? day : "";
};

module.exports = { formatDate, isIsoDay, todayIso, isoDate };
