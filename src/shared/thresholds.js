const STATUS = {
  HEALTHY: "healthy",
  WARNING: "warning",
  CRITICAL: "critical",
  UNKNOWN: "unknown"
};

function evaluateRange(value, healthyMax, warningMax) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return STATUS.UNKNOWN;
  }

  if (value < healthyMax) {
    return STATUS.HEALTHY;
  }

  if (value <= warningMax) {
    return STATUS.WARNING;
  }

  return STATUS.CRITICAL;
}

function evaluateCpuTemperature(tempC) {
  return evaluateRange(tempC, 75, 90);
}

function evaluateLaptopThermal(tempC) {
  return evaluateRange(tempC, 70, 85);
}

function evaluateRamUsage(usagePercent) {
  return evaluateRange(usagePercent, 70, 90);
}

function evaluateDiskUsage(usagePercent) {
  return evaluateRange(usagePercent, 80, 95);
}

function evaluateDiskSmart(smartStatus) {
  if (!smartStatus) {
    return STATUS.UNKNOWN;
  }

  const normalized = String(smartStatus).toLowerCase();
  if (["good", "ok", "passed"].some((label) => normalized.includes(label))) {
    return STATUS.HEALTHY;
  }

  if (["caution", "pred", "warning"].some((label) => normalized.includes(label))) {
    return STATUS.WARNING;
  }

  if (["bad", "fail", "critical"].some((label) => normalized.includes(label))) {
    return STATUS.CRITICAL;
  }

  return STATUS.UNKNOWN;
}

function evaluateBatteryHealth(healthPercent) {
  if (typeof healthPercent !== "number" || Number.isNaN(healthPercent)) {
    return STATUS.UNKNOWN;
  }

  if (healthPercent > 80) {
    return STATUS.HEALTHY;
  }

  if (healthPercent >= 50) {
    return STATUS.WARNING;
  }

  return STATUS.CRITICAL;
}

function severityRank(status) {
  switch (status) {
    case STATUS.CRITICAL:
      return 3;
    case STATUS.WARNING:
      return 2;
    case STATUS.HEALTHY:
      return 1;
    default:
      return 0;
  }
}

function getWorstStatus(statuses) {
  if (!Array.isArray(statuses) || statuses.length === 0) {
    return STATUS.UNKNOWN;
  }

  return statuses.reduce((worst, current) => (
    severityRank(current) > severityRank(worst) ? current : worst
  ), STATUS.UNKNOWN);
}

module.exports = {
  STATUS,
  evaluateCpuTemperature,
  evaluateLaptopThermal,
  evaluateRamUsage,
  evaluateDiskUsage,
  evaluateDiskSmart,
  evaluateBatteryHealth,
  getWorstStatus
};
