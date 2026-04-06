const http = require("node:http");
const { spawn } = require("node:child_process");

const DEFAULT_TIMEOUT_MS = 1200;
const LHM_ENDPOINT = "http://127.0.0.1:8085/data.json";

function httpGetJson(url, timeoutMs = DEFAULT_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const request = http.get(url, (response) => {
      let body = "";
      response.on("data", (chunk) => {
        body += chunk;
      });

      response.on("end", () => {
        if (response.statusCode < 200 || response.statusCode >= 300) {
          reject(new Error(`HTTP ${response.statusCode}`));
          return;
        }

        try {
          resolve(JSON.parse(body));
        } catch (error) {
          reject(new Error("Invalid JSON payload from sensor bridge"));
        }
      });
    });

    request.on("error", reject);
    request.setTimeout(timeoutMs, () => {
      request.destroy(new Error("Sensor bridge request timeout"));
    });
  });
}

function collectSensorsFromTree(node, collector = []) {
  if (!node || typeof node !== "object") {
    return collector;
  }

  if (node.Text && node.Value && typeof node.Text === "string") {
    collector.push({
      name: node.Text,
      value: node.Value,
      type: node.SensorType || "unknown"
    });
  }

  if (Array.isArray(node.Children)) {
    for (const child of node.Children) {
      collectSensorsFromTree(child, collector);
    }
  }

  return collector;
}

function parseNumber(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const match = String(value).match(/-?\d+(\.\d+)?/);
  if (!match) {
    return null;
  }

  return Number(match[0]);
}

function pickSensorValue(sensors, includes) {
  const needle = includes.map((item) => item.toLowerCase());
  const sensor = sensors.find((entry) => {
    const text = `${entry.name} ${entry.type}`.toLowerCase();
    return needle.every((token) => text.includes(token));
  });

  return sensor ? parseNumber(sensor.value) : null;
}

async function readFromLhmHttpApi() {
  const payload = await httpGetJson(LHM_ENDPOINT);
  const sensors = collectSensorsFromTree(payload);

  return {
    source: "LibreHardwareMonitor HTTP API",
    cpuTempC: pickSensorValue(sensors, ["cpu", "temperature"]),
    gpuTempC: pickSensorValue(sensors, ["gpu", "temperature"]),
    gpuUsagePercent: pickSensorValue(sensors, ["gpu", "load"])
  };
}

function readFromLibreHardwareMonitorWmi() {
  return new Promise((resolve, reject) => {
    const psCommand = [
      "$ErrorActionPreference = 'SilentlyContinue'",
      "$ns = 'root/LibreHardwareMonitor'",
      "$sensors = Get-CimInstance -Namespace $ns -ClassName Sensor",
      "$cpuTemp = ($sensors | Where-Object { $_.Name -match 'CPU.*Package|CPU Core|CPU Die' -and $_.SensorType -eq 'Temperature' } | Select-Object -First 1 -ExpandProperty Value)",
      "$gpuTemp = ($sensors | Where-Object { $_.Name -match 'GPU' -and $_.SensorType -eq 'Temperature' } | Select-Object -First 1 -ExpandProperty Value)",
      "$gpuLoad = ($sensors | Where-Object { $_.Name -match 'GPU Core' -and $_.SensorType -eq 'Load' } | Select-Object -First 1 -ExpandProperty Value)",
      "$result = @{ source='LibreHardwareMonitor WMI'; cpuTempC=$cpuTemp; gpuTempC=$gpuTemp; gpuUsagePercent=$gpuLoad }",
      "$result | ConvertTo-Json -Compress"
    ].join("; ");

    const proc = spawn("powershell", ["-NoProfile", "-Command", psCommand], {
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
      if (code !== 0 || !stdout.trim()) {
        reject(new Error(stderr || "LibreHardwareMonitor WMI query failed"));
        return;
      }

      try {
        const parsed = JSON.parse(stdout.trim());
        resolve({
          source: parsed.source,
          cpuTempC: parseNumber(parsed.cpuTempC),
          gpuTempC: parseNumber(parsed.gpuTempC),
          gpuUsagePercent: parseNumber(parsed.gpuUsagePercent)
        });
      } catch (error) {
        reject(new Error("Failed to parse LibreHardwareMonitor WMI payload"));
      }
    });
  });
}

async function getSensorBridgeMetrics() {
  try {
    return await readFromLhmHttpApi();
  } catch (_httpError) {
    try {
      return await readFromLibreHardwareMonitorWmi();
    } catch (_wmiError) {
      return {
        source: "systeminformation fallback",
        cpuTempC: null,
        gpuTempC: null,
        gpuUsagePercent: null
      };
    }
  }
}

module.exports = {
  getSensorBridgeMetrics
};
