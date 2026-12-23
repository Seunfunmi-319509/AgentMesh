export function sanitizeTaskId(taskId: string): string {
  return taskId.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12) || "task";
}

/** Account data entries written by every settlement, keyed by their purpose. */
export function auditEntryNames(taskId: string) {
  const auditKey = `audit.${sanitizeTaskId(taskId)}`;
  return {
    auditKey,
    digest: `${auditKey}.sha256`,
    risk: `${auditKey}.risk`,
    agents: `${auditKey}.agents`,
  };
}
