const {
  STATUS,
  evaluateCpuTemperature,
  evaluateLaptopThermal,
  evaluateRamUsage,
  evaluateDiskUsage,
  evaluateDiskSmart,
  evaluateBatteryHealth,
  getWorstStatus
} = require("../../shared/thresholds");
const { getHardwareSnapshot } = require("./systemInfoService");

const history = {
  cpuTemp: [],
  cpuUsage: []
};

const HISTORY_LIMIT = 30;

function pushHistoryValue(bucket, value) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return;
  }

  bucket.push(value);
  if (bucket.length > HISTORY_LIMIT) {
    bucket.shift();
  }
}

function average(values) {
  if (!Array.isArray(values) || values.length === 0) {
    return null;
  }

  const total = values.reduce((sum, value) => sum + value, 0);
  return Number((total / values.length).toFixed(1));
}

function statusMessageMap(component) {
  return {
    cpu: {
      healthy: "CPU is operating normally.",
      warning: "CPU temperature is elevated. Consider improving cooling.",
      critical: "CPU overheating! Immediate attention required.",
      unknown: "CPU health data is limited."
    },
    laptopThermal: {
      healthy: "Laptop chassis thermals are stable.",
      warning: "Laptop thermals are warm. Improve airflow and clean vents.",
      critical: "Laptop thermal condition is critical. Service is recommended.",
      unknown: "Laptop thermal data is limited."
    },
    memory: {
      healthy: "Memory usage is within a healthy range.",
      warning: "RAM usage is high. Close heavy applications.",
      critical: "RAM almost full! System performance at risk.",
      unknown: "Memory health data is limited."
    },
    disk: {
      healthy: "Disk usage and health look good.",
      warning: "Disk usage is high or SMART indicates caution.",
      critical: "Disk at risk! Capacity or SMART critical state detected.",
      unknown: "Disk SMART data unavailable."
    },
    gpu: {
      healthy: "GPU is operating normally.",
      warning: "GPU temperature/load is elevated.",
      critical: "GPU overheating or overloaded! Immediate attention required.",
      unknown: "GPU sensor data unavailable."
    },
    battery: {
      healthy: "Battery health is good.",
      warning: "Battery is degraded. Plan for maintenance.",
      critical: "Battery health is poor. Replacement recommended.",
      unknown: "Battery not detected or data unavailable."
    }
  }[component];
}

function getStatusMessage(component, status) {
  const lookup = statusMessageMap(component);
  return lookup[status] || lookup.unknown;
}

function evaluateGpuStatus(gpu) {
  const tempStatus = evaluateCpuTemperature(gpu.temperatureC);
  const usageStatus = (typeof gpu.usagePercent === "number" && gpu.usagePercent > 95)
    ? STATUS.WARNING
    : STATUS.UNKNOWN;

  return getWorstStatus([tempStatus, usageStatus]);
}

function evaluateDiskStatus(disks) {
  if (!Array.isArray(disks) || disks.length === 0) {
    return STATUS.UNKNOWN;
  }

  const states = disks.map((disk) => {
    const capacityState = evaluateDiskUsage(disk.usagePercent);
    const smartState = evaluateDiskSmart(disk.smartStatus);
    return getWorstStatus([capacityState, smartState]);
  });

  return getWorstStatus(states);
}

function createEvaluation(snapshot) {
  pushHistoryValue(history.cpuTemp, snapshot.cpu.temperatureC);
  pushHistoryValue(history.cpuUsage, snapshot.cpu.usagePercent);

  const cpuStatus = evaluateCpuTemperature(snapshot.cpu.temperatureC);
  const laptopThermalStatus = evaluateLaptopThermal(snapshot.laptopThermal?.temperatureC);
  const memoryStatus = evaluateRamUsage(snapshot.memory.usagePercent);
  const diskStatus = evaluateDiskStatus(snapshot.disk.disks);
  const gpuStatus = evaluateGpuStatus(snapshot.gpu);
  const batteryStatus = snapshot.battery.hasBattery
    ? evaluateBatteryHealth(snapshot.battery.healthPercent)
    : STATUS.UNKNOWN;

  const components = {
    cpu: {
      status: cpuStatus,
      message: getStatusMessage("cpu", cpuStatus)
    },
    laptopThermal: {
      status: laptopThermalStatus,
      message: getStatusMessage("laptopThermal", laptopThermalStatus)
    },
    memory: {
      status: memoryStatus,
      message: getStatusMessage("memory", memoryStatus)
    },
    disk: {
      status: diskStatus,
      message: getStatusMessage("disk", diskStatus)
    },
    gpu: {
      status: gpuStatus,
      message: getStatusMessage("gpu", gpuStatus)
    },
    battery: {
      status: batteryStatus,
      message: getStatusMessage("battery", batteryStatus)
    }
  };

  const globalStatus = getWorstStatus(Object.values(components).map((item) => item.status));

  const issues = Object.entries(components)
    .filter(([, value]) => value.status === STATUS.CRITICAL || value.status === STATUS.WARNING)
    .map(([key, value]) => ({
      component: key,
      severity: value.status,
      message: value.message
    }));

  return {
    globalStatus,
    hasCritical: globalStatus === STATUS.CRITICAL,
    components,
    issues,
    diagnostics: buildAdvancedDiagnostics(snapshot, components)
  };
}

function buildAdvancedDiagnostics(snapshot, components) {
  const diagnostics = [];

  const cpuAvgTemp = average(history.cpuTemp);
  const cpuAvgUsage = average(history.cpuUsage);

  if (components.cpu.status === STATUS.CRITICAL) {
    diagnostics.push({
      key: "cpu_overheat",
      severity: "critical",
      title: "CPU overheating",
      summary: "CPU temperature is in the critical range.",
      solutions: [
        "Close heavy apps and check Task Manager for high CPU processes.",
        "Use a hard, ventilated surface and remove dust from vents.",
        "Set Windows power mode to Balanced and update BIOS/chipset drivers.",
        "If high temperature persists, service the cooling system and replace thermal paste."
      ]
    });
  }

  if (
    typeof cpuAvgTemp === "number"
    && typeof cpuAvgUsage === "number"
    && cpuAvgTemp >= 85
    && cpuAvgUsage <= 45
  ) {
    diagnostics.push({
      key: "thermal_paste_risk",
      severity: "warning",
      title: "Thermal paste or cooling efficiency risk",
      summary: "Temperature remains high even at moderate CPU load.",
      solutions: [
        "Clean fans/heatsink and verify fan RPM behavior.",
        "Check for dried thermal paste or poor heatsink contact.",
        "Book laptop service for internal cleaning and thermal paste replacement if trend continues."
      ]
    });
  }

  if (components.laptopThermal.status === STATUS.CRITICAL) {
    diagnostics.push({
      key: "laptop_thermal_critical",
      severity: "critical",
      title: "Laptop thermal condition critical",
      summary: "Chassis/thermal-zone readings indicate unsafe heat.",
      solutions: [
        "Stop gaming/rendering workload immediately and cool down the machine.",
        "Inspect air intake/exhaust blockage and clean dust buildup.",
        "Run full service: fan cleaning, thermal pad inspection, thermal paste replacement."
      ]
    });
  }

  if (components.gpu.status === STATUS.WARNING || components.gpu.status === STATUS.CRITICAL) {
    diagnostics.push({
      key: "gpu_thermal_or_load",
      severity: components.gpu.status,
      title: "GPU thermal/load concern",
      summary: "GPU is running hot or at sustained heavy load.",
      solutions: [
        "Limit frame rate or graphics quality to reduce heat.",
        "Update GPU drivers and disable unnecessary background overlays.",
        "If temperature stays high, clean cooling module and service GPU thermal paste/pads."
      ]
    });
  }

  if (components.battery.status === STATUS.WARNING || components.battery.status === STATUS.CRITICAL) {
    diagnostics.push({
      key: "battery_degradation",
      severity: components.battery.status,
      title: "Battery degradation detected",
      summary: "Battery health is lower than expected.",
      solutions: [
        "Use manufacturer battery care mode (charge cap at 80% when plugged in).",
        "Avoid high heat while charging; heat accelerates battery wear.",
        "If health is below 50%, plan battery replacement via authorized service center."
      ]
    });
  }

  if (components.disk.status === STATUS.CRITICAL) {
    diagnostics.push({
      key: "disk_critical",
      severity: "critical",
      title: "Disk reliability risk",
      summary: "Disk usage or SMART data indicates a high-risk condition.",
      solutions: [
        "Back up important data immediately.",
        "Keep at least 15-20% free space for system stability.",
        "Run vendor disk diagnostics and replace failing drive if SMART errors increase."
      ]
    });
  }

  if (diagnostics.length === 0) {
    diagnostics.push({
      key: "no_critical_findings",
      severity: "healthy",
      title: "No advanced hardware risks detected",
      summary: "Current trends look stable.",
      solutions: [
        "Keep vents clean and monitor monthly for trend changes.",
        "Run OS and driver updates to maintain thermal and power efficiency."
      ]
    });
  }

  return {
    cpuAverageTempC: cpuAvgTemp,
    cpuAverageUsagePercent: cpuAvgUsage,
    entries: diagnostics
  };
}

async function getEvaluatedSnapshot() {
  const snapshot = await getHardwareSnapshot();
  const evaluation = createEvaluation(snapshot);

  return {
    snapshot,
    evaluation
  };
}

module.exports = {
  getEvaluatedSnapshot
};
