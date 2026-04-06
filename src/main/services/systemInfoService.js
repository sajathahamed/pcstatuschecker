const si = require("systeminformation");
const { spawn } = require("node:child_process");
const { getSensorBridgeMetrics } = require("./sensorBridgeService");

const FALLBACK_CACHE_MS = 15000;

let fallbackCache = {
  timestamp: 0,
  data: null
};

function parseNumber(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const parsed = Number(value);
  if (Number.isNaN(parsed)) {
    return null;
  }

  return parsed;
}

function clampPercent(value) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return null;
  }

  return Math.max(0, Math.min(100, Number(value.toFixed(1))));
}

function runPowerShellJson(command) {
  return new Promise((resolve, reject) => {
    const proc = spawn("powershell", ["-NoProfile", "-Command", command], {
      windowsHide: true
    });

    let stdout = "";
    let stderr = "";

    proc.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    proc.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    proc.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(stderr || "PowerShell command failed"));
        return;
      }

      const payload = stdout.trim();
      if (!payload) {
        resolve(null);
        return;
      }

      try {
        resolve(JSON.parse(payload));
      } catch (_error) {
        reject(new Error("Unable to parse PowerShell JSON output"));
      }
    });
  });
}

async function getWindowsFallbackData() {
  const now = Date.now();
  if (fallbackCache.data && (now - fallbackCache.timestamp) < FALLBACK_CACHE_MS) {
    return fallbackCache.data;
  }

  const psScript = [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "$gpuSamples = (Get-Counter '\\GPU Engine(*)\\Utilization Percentage').CounterSamples",
    "$gpu3d = ($gpuSamples | Where-Object { $_.InstanceName -match 'engtype_3D' } | Measure-Object -Property CookedValue -Sum).Sum",
    "$gpuUsage = if ($null -eq $gpu3d) { $null } else { [math]::Round([math]::Min($gpu3d, 100), 1) }",
    "$gpuTemp = (Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature | Select-Object -First 1 -ExpandProperty CurrentTemperature)",
    "$gpuTempC = if ($gpuTemp) { [math]::Round(($gpuTemp / 10) - 273.15, 1) } else { $null }",
    "$batt = Get-CimInstance Win32_Battery | Select-Object -First 1",
    "$charge = if ($batt) { $batt.EstimatedChargeRemaining } else { $null }",
    "$design = (Get-CimInstance -Namespace root/wmi -ClassName BatteryStaticData | Select-Object -First 1 -ExpandProperty DesignedCapacity)",
    "$full = (Get-CimInstance -Namespace root/wmi -ClassName BatteryFullChargedCapacity | Select-Object -First 1 -ExpandProperty FullChargedCapacity)",
    "$health = if ($design -and $full -and $design -gt 0) { [math]::Round(($full / $design) * 100, 1) } else { $null }",
    "$thermalZones = Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature",
    "$thermalC = $thermalZones | ForEach-Object { [math]::Round(($_.CurrentTemperature / 10) - 273.15, 1) }",
    "$laptopTemp = if ($thermalC) { ($thermalC | Measure-Object -Maximum).Maximum } else { $null }",
    "$result = @{ gpuUsagePercent=$gpuUsage; gpuTempC=$gpuTempC; batteryCharge=$charge; batteryHealth=$health; laptopTempC=$laptopTemp }",
    "$result | ConvertTo-Json -Compress"
  ].join("; ");

  try {
    const raw = await runPowerShellJson(psScript);
    const normalized = {
      gpuUsagePercent: clampPercent(parseNumber(raw?.gpuUsagePercent)),
      gpuTempC: parseNumber(raw?.gpuTempC),
      batteryCharge: clampPercent(parseNumber(raw?.batteryCharge)),
      batteryHealth: clampPercent(parseNumber(raw?.batteryHealth)),
      laptopTempC: parseNumber(raw?.laptopTempC)
    };

    fallbackCache = {
      timestamp: now,
      data: normalized
    };

    return normalized;
  } catch (_error) {
    return {
      gpuUsagePercent: null,
      gpuTempC: null,
      batteryCharge: null,
      batteryHealth: null,
      laptopTempC: null
    };
  }
}

function safePercent(used, total) {
  if (!total || total <= 0) {
    return null;
  }

  return Number(((used / total) * 100).toFixed(1));
}

async function getCpuData(bridgeMetrics, fallbackMetrics) {
  const [load, temperature] = await Promise.all([
    si.currentLoad(),
    si.cpuTemperature()
  ]);

  const usagePercent = Number(load.currentLoad.toFixed(1));
  const temperatureC = bridgeMetrics.cpuTempC
    ?? (temperature.main || temperature.max || null)
    ?? fallbackMetrics.laptopTempC;

  return {
    usagePercent,
    temperatureC,
    source: bridgeMetrics.source
  };
}

async function getMemoryData() {
  const memory = await si.mem();
  return {
    totalBytes: memory.total,
    usedBytes: memory.active || memory.used,
    usagePercent: safePercent(memory.active || memory.used, memory.total)
  };
}

async function getDiskData() {
  const [fsSizes, diskLayout] = await Promise.all([
    si.fsSize(),
    si.diskLayout()
  ]);

  const disks = fsSizes
    .filter((volume) => volume.type && volume.size > 0)
    .map((volume) => {
      const usagePercent = safePercent(volume.used, volume.size);
      const layout = diskLayout.find((item) => {
        const lookup = `${item.device || ""} ${item.name || ""} ${item.serialNum || ""}`.toLowerCase();
        return lookup.includes(String(volume.fs || "").toLowerCase()) || lookup.includes(String(volume.mount || "").toLowerCase());
      });

      return {
        fs: volume.fs,
        mount: volume.mount,
        type: volume.type,
        totalBytes: volume.size,
        usedBytes: volume.used,
        usagePercent,
        smartStatus: layout?.smartStatus || "Unknown"
      };
    });

  return {
    disks
  };
}

async function getGpuData(bridgeMetrics, fallbackMetrics) {
  const graphics = await si.graphics();

  const primaryController = graphics.controllers?.[0] || null;

  const memoryBasedUsage = (
    typeof primaryController?.memoryUsed === "number"
    && typeof primaryController?.memoryTotal === "number"
    && primaryController.memoryTotal > 0
  )
    ? Number(((primaryController.memoryUsed / primaryController.memoryTotal) * 100).toFixed(1))
    : null;

  const usagePercent = bridgeMetrics.gpuUsagePercent
    ?? (typeof primaryController?.utilizationGpu === "number" ? Number(primaryController.utilizationGpu.toFixed(1)) : null)
    ?? memoryBasedUsage
    ?? fallbackMetrics.gpuUsagePercent;

  const temperatureC = bridgeMetrics.gpuTempC
    ?? (typeof primaryController?.temperatureGpu === "number" ? Number(primaryController.temperatureGpu.toFixed(1)) : null)
    ?? fallbackMetrics.gpuTempC;

  return {
    model: primaryController?.model || "Unknown GPU",
    usagePercent,
    temperatureC,
    source: bridgeMetrics.source
  };
}

async function getBatteryData() {
  const [battery, fallbackMetrics] = await Promise.all([
    si.battery(),
    getWindowsFallbackData()
  ]);

  const designed = battery.designedcapacity || null;
  const max = battery.maxcapacity || null;
  const healthPercent = designed && max && designed > 0
    ? Number(((max / designed) * 100).toFixed(1))
    : (battery.hasbattery ? Number(battery.percent || 0) : fallbackMetrics.batteryHealth);

  const hasBattery = Boolean(battery.hasbattery || fallbackMetrics.batteryCharge !== null);

  return {
    hasBattery,
    charging: battery.ischarging,
    chargePercent: hasBattery
      ? Number((battery.percent ?? fallbackMetrics.batteryCharge ?? 0).toFixed(1))
      : null,
    healthPercent,
    cycleCount: battery.cyclecount || null
  };
}

async function getLaptopThermalData(cpuData, fallbackMetrics) {
  const cpuTemperature = await si.cpuTemperature();

  const thermalC = fallbackMetrics.laptopTempC
    ?? cpuTemperature.main
    ?? cpuTemperature.max
    ?? cpuData.temperatureC
    ?? null;

  return {
    temperatureC: thermalC,
    source: fallbackMetrics.laptopTempC !== null ? "Windows ACPI Thermal" : cpuData.source
  };
}

async function getHardwareSnapshot() {
  const [bridgeMetrics, fallbackMetrics] = await Promise.all([
    getSensorBridgeMetrics(),
    getWindowsFallbackData()
  ]);

  const [cpu, memory, disk, gpu, battery, system] = await Promise.all([
    getCpuData(bridgeMetrics, fallbackMetrics),
    getMemoryData(),
    getDiskData(),
    getGpuData(bridgeMetrics, fallbackMetrics),
    getBatteryData(),
    si.system()
  ]);

  const laptopThermal = await getLaptopThermalData(cpu, fallbackMetrics);

  return {
    timestamp: Date.now(),
    system: {
      manufacturer: system.manufacturer,
      model: system.model,
      serial: system.serial
    },
    cpu,
    laptopThermal,
    memory,
    disk,
    gpu,
    battery
  };
}

module.exports = {
  getHardwareSnapshot
};
