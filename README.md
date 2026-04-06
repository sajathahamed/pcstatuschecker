# PC Status Checker

Production-ready Electron desktop application for Windows that continuously monitors hardware health and alerts on critical conditions.

## Features

- Automatic hardware scan on startup with loading state
- Real-time dashboard updates every 2 seconds
- CPU, RAM, Disk, GPU, and Battery monitoring
- Dedicated laptop/chassis thermal monitoring
- Health status indicators:
  - ✅ Healthy (Green)
  - ⚠ Warning (Yellow)
  - ❌ Critical (Red)
- Automatic issue detection with clear remediation messages
- Global danger banner + notification + sound alert for critical events
- Optional system tray support (enabled by default)
- Optional Windows auto-start toggle in UI
- Optional Advanced Diagnostics toggle in UI with root-cause hints and solution steps
- NSIS Windows installer (.exe) via Electron Builder

## Tech Stack

- Electron + Node.js
- Frontend: HTML, CSS, JavaScript
- Backend: Node.js services
- Telemetry: `systeminformation`
- Temperature/sensor integration path:
  - LibreHardwareMonitor HTTP API (`http://127.0.0.1:8085/data.json`) if available
  - LibreHardwareMonitor WMI namespace (`root/LibreHardwareMonitor`) fallback
  - Windows ACPI/CIM fallback probes for battery, GPU usage hints, and thermal zone data
  - `systeminformation` fallback when LibreHardwareMonitor is not available

## Project Structure

```text
pcstatuschecker/
├─ build/
│  └─ icon.ico
├─ scripts/
│  └─ create-icon.ps1
├─ src/
│  ├─ main/
│  │  ├─ main.js
│  │  ├─ preload.js
│  │  └─ services/
│  │     ├─ monitorService.js
│  │     ├─ sensorBridgeService.js
│  │     └─ systemInfoService.js
│  ├─ renderer/
│  │  ├─ app.js
│  │  ├─ index.html
│  │  └─ styles.css
│  └─ shared/
│     └─ thresholds.js
├─ .gitignore
├─ package.json
└─ README.md
```

## Threshold Rules Implemented

- CPU Temp:
  - `<75°C` Healthy
  - `75–90°C` Warning
  - `>90°C` Critical
- RAM Usage:
  - `<70%` Healthy
  - `70–90%` Warning
  - `>90%` Critical
- Disk Usage:
  - `<80%` Healthy
  - `80–95%` Warning
  - `>95%` Critical
- Disk SMART:
  - `Good/OK/Passed` Healthy
  - `Caution/Pred/Warning` Warning
  - `Bad/Fail/Critical` Critical
- Battery Health:
  - `>80%` Healthy
  - `50–80%` Warning
  - `<50%` Critical

## Install Dependencies

```powershell
npm install
```

## Generate App Icon (optional, already scripted)

```powershell
npm run create:icon
```

## Run in Development

```powershell
npm run dev
```

## Build Windows Installer (.exe)

```powershell
npm run dist:win
```

Installer output:

- `release/PC Status Checker Setup <version>.exe`

## Run Installer

1. Open the generated setup executable from `release/`.
2. Complete install wizard (supports install/uninstall + desktop shortcut).
3. Launch **PC Status Checker**.
4. App starts scanning automatically and then updates every 2 seconds.

## LibreHardwareMonitor Integration Notes

For best temperature/sensor accuracy, run LibreHardwareMonitor with either:

- HTTP JSON endpoint enabled on `127.0.0.1:8085`, or
- WMI namespace publishing enabled (`root/LibreHardwareMonitor`)

If unavailable, app automatically falls back to `systeminformation`.

## Performance Notes

- Polling is fixed to a lightweight 2-second interval.
- Data collection uses async parallel requests where possible.
- Windows fallback probes are cached to avoid high overhead.
- Errors are handled gracefully and monitoring continues.

## Advanced Diagnostics

- Detects sustained high thermals and recommends actions.
- Flags possible cooling degradation and suggests service checks.
- Provides guidance for:
  - CPU/GPU overheating
  - Battery degradation
  - Disk reliability risks
  - Possible thermal paste replacement need based on trend patterns

## Production Behavior

- App is packaged with Electron runtime and does **not** require Node.js installation on end-user machines.
- Monitoring continues while app is open (including tray-minimized mode).
