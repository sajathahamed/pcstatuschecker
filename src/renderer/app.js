const STATUS_META = {
  healthy: { label: "✅ Healthy" },
  warning: { label: "⚠ Warning" },
  critical: { label: "❌ Critical" },
  unknown: { label: "• Unknown" }
};

const els = {
  loadingState: document.getElementById("loadingState"),
  dashboard: document.getElementById("dashboard"),
  dangerBanner: document.getElementById("globalDangerBanner"),
  systemName: document.getElementById("systemName"),
  lastUpdated: document.getElementById("lastUpdated"),
  sensorSource: document.getElementById("sensorSource"),
  autoStartToggle: document.getElementById("autoStartToggle"),
  advancedToggle: document.getElementById("advancedToggle"),
  advancedPanel: document.getElementById("advancedPanel"),
  advancedMeta: document.getElementById("advancedMeta"),
  advancedList: document.getElementById("advancedList"),
  issuesList: document.getElementById("issuesList")
};

let advancedVisible = false;

function bytesToGb(bytes) {
  if (typeof bytes !== "number") {
    return "--";
  }

  return `${(bytes / (1024 ** 3)).toFixed(1)} GB`;
}

function formatPercent(value) {
  if (typeof value !== "number") {
    return "--";
  }

  return `${value.toFixed(1)}%`;
}

function formatTemp(value) {
  if (typeof value !== "number") {
    return "--";
  }

  return `${value.toFixed(1)}°C`;
}

function applyCardStatus(cardId, status, lineId, messageId, message) {
  const card = document.getElementById(cardId);
  const line = document.getElementById(lineId);
  const text = STATUS_META[status] || STATUS_META.unknown;

  card.classList.remove("status-healthy", "status-warning", "status-critical");

  if (status === "healthy" || status === "warning" || status === "critical") {
    card.classList.add(`status-${status}`);
  }

  line.textContent = `Status: ${text.label}`;
  document.getElementById(messageId).textContent = message || "No status message available.";
}

function renderAdvancedDiagnostics(diagnostics) {
  els.advancedList.innerHTML = "";

  const avgTemp = diagnostics?.cpuAverageTempC;
  const avgUsage = diagnostics?.cpuAverageUsagePercent;
  const tempLabel = typeof avgTemp === "number" ? `${avgTemp.toFixed(1)}°C` : "N/A";
  const usageLabel = typeof avgUsage === "number" ? `${avgUsage.toFixed(1)}%` : "N/A";

  els.advancedMeta.textContent = `Trend window: CPU Avg Temp ${tempLabel} • CPU Avg Usage ${usageLabel}`;

  const entries = diagnostics?.entries || [];
  entries.forEach((entry) => {
    const box = document.createElement("section");
    const severityClass = entry.severity === "critical"
      ? "advanced-critical"
      : (entry.severity === "warning" ? "advanced-warning" : "advanced-healthy");
    box.className = `advanced-item ${severityClass}`;

    const title = document.createElement("h4");
    title.textContent = entry.title;

    const summary = document.createElement("p");
    summary.textContent = entry.summary;

    const list = document.createElement("ul");
    (entry.solutions || []).forEach((solution) => {
      const li = document.createElement("li");
      li.textContent = solution;
      list.appendChild(li);
    });

    box.appendChild(title);
    box.appendChild(summary);
    box.appendChild(list);
    els.advancedList.appendChild(box);
  });
}

function updateIssues(issues) {
  els.issuesList.innerHTML = "";

  if (!Array.isArray(issues) || issues.length === 0) {
    const item = document.createElement("li");
    item.textContent = "No warnings or critical issues detected.";
    els.issuesList.appendChild(item);
    return;
  }

  issues.forEach((issue) => {
    const item = document.createElement("li");
    const icon = issue.severity === "critical" ? "❌" : "⚠";
    item.textContent = `${icon} ${issue.component.toUpperCase()}: ${issue.message}`;
    els.issuesList.appendChild(item);
  });
}

function playDangerTone() {
  const context = new AudioContext();
  const oscillator = context.createOscillator();
  const gain = context.createGain();

  oscillator.type = "sawtooth";
  oscillator.frequency.value = 740;
  gain.gain.value = 0.04;

  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.22);
}

function renderPayload(payload) {
  if (!payload || payload.error) {
    els.systemName.textContent = payload?.error || "Unable to read hardware telemetry.";
    return;
  }

  const { snapshot, evaluation } = payload;

  els.loadingState.classList.add("hidden");
  els.dashboard.classList.remove("hidden");

  const systemLabel = `${snapshot.system.manufacturer || "Unknown"} ${snapshot.system.model || "PC"}`;
  els.systemName.textContent = `${systemLabel} • Serial: ${snapshot.system.serial || "N/A"}`;
  els.lastUpdated.textContent = `Last updated: ${new Date(snapshot.timestamp).toLocaleTimeString()}`;
  els.sensorSource.textContent = `Sensor source: CPU ${snapshot.cpu.source} • GPU ${snapshot.gpu.source}`;

  document.getElementById("cpuUsage").textContent = formatPercent(snapshot.cpu.usagePercent);
  document.getElementById("cpuTemp").textContent = formatTemp(snapshot.cpu.temperatureC);

  document.getElementById("ramUsage").textContent = formatPercent(snapshot.memory.usagePercent);
  document.getElementById("ramUsed").textContent = `${bytesToGb(snapshot.memory.usedBytes)} / ${bytesToGb(snapshot.memory.totalBytes)}`;

  const primaryDisk = snapshot.disk.disks?.[0];
  document.getElementById("diskUsage").textContent = formatPercent(primaryDisk?.usagePercent);
  document.getElementById("diskSmart").textContent = primaryDisk?.smartStatus || "Unknown";

  document.getElementById("gpuUsage").textContent = formatPercent(snapshot.gpu.usagePercent);
  document.getElementById("gpuTemp").textContent = formatTemp(snapshot.gpu.temperatureC);

  document.getElementById("batteryCharge").textContent = snapshot.battery.hasBattery
    ? formatPercent(snapshot.battery.chargePercent)
    : "Not available";
  document.getElementById("batteryHealth").textContent = snapshot.battery.hasBattery
    ? formatPercent(snapshot.battery.healthPercent)
    : "Not available";

  document.getElementById("laptopTemp").textContent = formatTemp(snapshot.laptopThermal?.temperatureC);
  document.getElementById("laptopTempSource").textContent = snapshot.laptopThermal?.source || "Unknown";

  applyCardStatus("cardCpu", evaluation.components.cpu.status, "cpuStatus", "cpuMessage", evaluation.components.cpu.message);
  applyCardStatus("cardRam", evaluation.components.memory.status, "ramStatus", "ramMessage", evaluation.components.memory.message);
  applyCardStatus("cardLaptopThermal", evaluation.components.laptopThermal.status, "laptopThermalStatus", "laptopThermalMessage", evaluation.components.laptopThermal.message);
  applyCardStatus("cardDisk", evaluation.components.disk.status, "diskStatus", "diskMessage", evaluation.components.disk.message);
  applyCardStatus("cardGpu", evaluation.components.gpu.status, "gpuStatus", "gpuMessage", evaluation.components.gpu.message);
  applyCardStatus("cardBattery", evaluation.components.battery.status, "batteryStatus", "batteryMessage", evaluation.components.battery.message);

  if (evaluation.hasCritical) {
    els.dangerBanner.classList.remove("hidden");
  } else {
    els.dangerBanner.classList.add("hidden");
  }

  updateIssues(evaluation.issues);

  renderAdvancedDiagnostics(evaluation.diagnostics);
  els.advancedPanel.classList.toggle("hidden", !advancedVisible);
}

async function bootstrap() {
  try {
    const initialData = await window.healthApi.getInitialHealth();
    renderPayload(initialData);

    window.healthApi.onHealthUpdate(renderPayload);
    window.healthApi.onDangerAlert(() => {
      els.dangerBanner.classList.remove("hidden");
      playDangerTone();
    });

    els.autoStartToggle.addEventListener("change", async (event) => {
      await window.healthApi.setAutoStart(event.target.checked);
    });

    els.advancedToggle.addEventListener("change", (event) => {
      advancedVisible = event.target.checked;
      els.advancedPanel.classList.toggle("hidden", !advancedVisible);
    });
  } catch (error) {
    renderPayload({ error: "Failed to initialize dashboard." });
  }
}

bootstrap();
