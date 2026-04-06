param(
  [string]$OutputPath = "build/icon.ico"
)

Add-Type -AssemblyName System.Drawing

$resolved = Join-Path (Get-Location) $OutputPath
$dir = Split-Path -Parent $resolved
if (-not (Test-Path $dir)) {
  New-Item -ItemType Directory -Path $dir | Out-Null
}

$size = 256
$bmp = New-Object System.Drawing.Bitmap $size, $size
$graphics = [System.Drawing.Graphics]::FromImage($bmp)
$graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias

$bgRect = New-Object System.Drawing.Rectangle 0, 0, $size, $size
$bgStart = [System.Drawing.Color]::FromArgb(16, 31, 47)
$bgEnd = [System.Drawing.Color]::FromArgb(21, 65, 97)
$gradient = New-Object System.Drawing.Drawing2D.LinearGradientBrush $bgRect, $bgStart, $bgEnd, 45
$graphics.FillRectangle($gradient, $bgRect)

$pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(60, 201, 255), 12)
$graphics.DrawEllipse($pen, 24, 24, 208, 208)

$linePen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(46, 194, 126), 10)
$points = @(
  (New-Object System.Drawing.Point 52, 150),
  (New-Object System.Drawing.Point 92, 110),
  (New-Object System.Drawing.Point 132, 140),
  (New-Object System.Drawing.Point 176, 90),
  (New-Object System.Drawing.Point 206, 116)
)
$graphics.DrawLines($linePen, $points)

$brush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(238, 245, 255))
$font = New-Object System.Drawing.Font("Segoe UI", 52, [System.Drawing.FontStyle]::Bold)
$graphics.DrawString("PC", $font, $brush, 54, 34)

$icon = [System.Drawing.Icon]::FromHandle($bmp.GetHicon())
$fs = [System.IO.File]::Open($resolved, [System.IO.FileMode]::Create)
$icon.Save($fs)
$fs.Close()

$graphics.Dispose()
$bmp.Dispose()
$pen.Dispose()
$linePen.Dispose()
$brush.Dispose()
$font.Dispose()
$gradient.Dispose()

Write-Output "Icon generated at $resolved"
