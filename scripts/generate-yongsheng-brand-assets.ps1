$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$publicDir = Join-Path $root 'public'
$macIconDir = Join-Path $root 'resources\icons\macos'

$logoPath = Join-Path $publicDir 'logo.png'
$iconPngPath = Join-Path $publicDir 'icon.png'
$iconIcoPath = Join-Path $publicDir 'icon.ico'
$iconIcnsPath = Join-Path $macIconDir 'icon.icns'

function New-BrandBitmap {
  param(
    [int]$Size
  )

  $bitmap = New-Object System.Drawing.Bitmap $Size, $Size
  $bitmap.SetResolution(96, 96)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

  $rect = New-Object System.Drawing.Rectangle 0, 0, $Size, $Size
  $bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $rect,
    [System.Drawing.Color]::FromArgb(255, 16, 20, 29),
    [System.Drawing.Color]::FromArgb(255, 8, 10, 16),
    135
  )
  $graphics.FillRectangle($bgBrush, $rect)

  $glowBrushOuter = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(28, 236, 191, 116))
  $glowBrushInner = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(48, 248, 219, 164))
  $graphics.FillEllipse($glowBrushOuter, $Size * 0.14, $Size * 0.04, $Size * 0.72, $Size * 0.50)
  $graphics.FillEllipse($glowBrushInner, $Size * 0.26, $Size * 0.12, $Size * 0.48, $Size * 0.32)

  $shadowPen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(58, 0, 0, 0)), ($Size * 0.14)
  $shadowPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $shadowPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $graphics.TranslateTransform($Size * 0.53, $Size * 0.40)
  $graphics.RotateTransform(-24)
  $graphics.DrawEllipse($shadowPen, -($Size * 0.19), -($Size * 0.10), $Size * 0.38, $Size * 0.20)
  $graphics.ResetTransform()

  $loopBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.PointF ($Size * 0.26), ($Size * 0.16)),
    (New-Object System.Drawing.PointF ($Size * 0.74), ($Size * 0.62)),
    [System.Drawing.Color]::FromArgb(255, 249, 228, 188),
    [System.Drawing.Color]::FromArgb(255, 127, 78, 28)
  )
  $blend = New-Object System.Drawing.Drawing2D.ColorBlend
  $blend.Colors = @(
    [System.Drawing.Color]::FromArgb(255, 247, 220, 166),
    [System.Drawing.Color]::FromArgb(255, 208, 154, 72),
    [System.Drawing.Color]::FromArgb(255, 114, 70, 26),
    [System.Drawing.Color]::FromArgb(255, 250, 233, 194)
  )
  $blend.Positions = @(0.0, 0.32, 0.72, 1.0)
  $loopBrush.InterpolationColors = $blend

  $ringPen = New-Object System.Drawing.Pen($loopBrush, ($Size * 0.13))
  $ringPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $ringPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $graphics.TranslateTransform($Size * 0.50, $Size * 0.38)
  $graphics.RotateTransform(-24)
  $graphics.DrawEllipse($ringPen, -($Size * 0.19), -($Size * 0.10), $Size * 0.38, $Size * 0.20)
  $graphics.ResetTransform()

  $cutPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(205, 22, 16, 14), ($Size * 0.045))
  $cutPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $cutPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $graphics.DrawBezier(
    $cutPen,
    (New-Object System.Drawing.PointF ($Size * 0.33), ($Size * 0.54)),
    (New-Object System.Drawing.PointF ($Size * 0.40), ($Size * 0.40)),
    (New-Object System.Drawing.PointF ($Size * 0.55), ($Size * 0.36)),
    (New-Object System.Drawing.PointF ($Size * 0.69), ($Size * 0.33))
  )

  $accentBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(46, 255, 255, 255))
  $graphics.FillEllipse($accentBrush, $Size * 0.35, $Size * 0.25, $Size * 0.14, $Size * 0.09)

  $graphics.Dispose()
  $bgBrush.Dispose()
  $glowBrushOuter.Dispose()
  $glowBrushInner.Dispose()
  $shadowPen.Dispose()
  $loopBrush.Dispose()
  $ringPen.Dispose()
  $cutPen.Dispose()
  $accentBrush.Dispose()

  return $bitmap
}

function Save-Png {
  param(
    [System.Drawing.Bitmap]$Bitmap,
    [string]$Path
  )

  $dir = Split-Path -Parent $Path
  if (-not (Test-Path $dir)) {
    New-Item -ItemType Directory -Path $dir | Out-Null
  }
  $Bitmap.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
}

function Convert-BitmapToPngBytes {
  param([System.Drawing.Bitmap]$Bitmap)
  $memory = New-Object System.IO.MemoryStream
  $Bitmap.Save($memory, [System.Drawing.Imaging.ImageFormat]::Png)
  $bytes = $memory.ToArray()
  $memory.Dispose()
  return $bytes
}

function Write-IcoFromPng {
  param(
    [byte[]]$PngBytes,
    [string]$Path,
    [int]$Width,
    [int]$Height
  )

  $dir = Split-Path -Parent $Path
  if (-not (Test-Path $dir)) {
    New-Item -ItemType Directory -Path $dir | Out-Null
  }

  $fs = [System.IO.File]::Open($Path, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write)
  $writer = New-Object System.IO.BinaryWriter $fs

  $writer.Write([UInt16]0)
  $writer.Write([UInt16]1)
  $writer.Write([UInt16]1)
  $widthByte = if ($Width -ge 256) { 0 } else { $Width }
  $heightByte = if ($Height -ge 256) { 0 } else { $Height }
  $writer.Write([byte]$widthByte)
  $writer.Write([byte]$heightByte)
  $writer.Write([byte]0)
  $writer.Write([byte]0)
  $writer.Write([UInt16]1)
  $writer.Write([UInt16]32)
  $writer.Write([UInt32]$PngBytes.Length)
  $writer.Write([UInt32]22)
  $writer.Write($PngBytes)
  $writer.Flush()
  $writer.Dispose()
  $fs.Dispose()
}

function Write-IcnsFromPngSet {
  param(
    [hashtable]$Entries,
    [string]$Path
  )

  $dir = Split-Path -Parent $Path
  if (-not (Test-Path $dir)) {
    New-Item -ItemType Directory -Path $dir | Out-Null
  }

  $orderedKeys = @('ic08', 'ic09', 'ic10') | Where-Object { $Entries.ContainsKey($_) }
  $totalLength = 8
  foreach ($key in $orderedKeys) {
    $totalLength += 8 + $Entries[$key].Length
  }

  $fs = [System.IO.File]::Open($Path, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write)
  $writer = New-Object System.IO.BinaryWriter $fs

  $writer.Write([byte[]][System.Text.Encoding]::ASCII.GetBytes('icns'))
  $writer.Write([byte[]][BitConverter]::GetBytes([System.Net.IPAddress]::HostToNetworkOrder([int]$totalLength)))

  foreach ($key in $orderedKeys) {
    $data = $Entries[$key]
    $chunkLength = 8 + $data.Length
    $writer.Write([byte[]][System.Text.Encoding]::ASCII.GetBytes($key))
    $writer.Write([byte[]][BitConverter]::GetBytes([System.Net.IPAddress]::HostToNetworkOrder([int]$chunkLength)))
    $writer.Write($data)
  }

  $writer.Flush()
  $writer.Dispose()
  $fs.Dispose()
}

$logoBitmap = New-BrandBitmap -Size 1024
$iconBitmap = New-BrandBitmap -Size 512
$smallBitmap = New-BrandBitmap -Size 256

Save-Png -Bitmap $logoBitmap -Path $logoPath
Save-Png -Bitmap $iconBitmap -Path $iconPngPath
Write-IcoFromPng -PngBytes (Convert-BitmapToPngBytes -Bitmap $iconBitmap) -Path $iconIcoPath -Width 512 -Height 512
Write-IcnsFromPngSet -Entries @{
  ic08 = (Convert-BitmapToPngBytes -Bitmap $smallBitmap)
  ic09 = (Convert-BitmapToPngBytes -Bitmap $iconBitmap)
  ic10 = (Convert-BitmapToPngBytes -Bitmap $logoBitmap)
} -Path $iconIcnsPath

$logoBitmap.Dispose()
$iconBitmap.Dispose()
$smallBitmap.Dispose()

Write-Output "Generated assets:"
Write-Output " - $logoPath"
Write-Output " - $iconPngPath"
Write-Output " - $iconIcoPath"
Write-Output " - $iconIcnsPath"
