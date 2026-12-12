export const statuses = [
  "QUEUED",
  "SCHEDULED",
  "PROCESSING",
  "PUBLISHED",
  "FAILED",
];
export const platforms = ["FACEBOOK", "INSTAGRAM"];
export const localTime = (value) =>
  value
    ? new Date(value).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
export const titleCase = (value) =>
  value ? value[0] + value.slice(1).toLowerCase() : "";
export const activeJob = (job) => !["FAILED", "PUBLISHED"].includes(job.status);
export const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
