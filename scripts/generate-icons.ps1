$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Drawing

function Set-GraphicsQuality {
  param([System.Drawing.Graphics]$Graphics)

  $Graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $Graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $Graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $Graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
}

function Save-ResizedPng {
  param(
    [System.Drawing.Image]$SourceImage,
    [int]$Size,
    [string]$OutputPath
  )

  $bitmap = New-Object System.Drawing.Bitmap($Size, $Size)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)

  try {
    Set-GraphicsQuality -Graphics $graphics
    $graphics.Clear([System.Drawing.Color]::Transparent)
    $graphics.DrawImage($SourceImage, 0, 0, $Size, $Size)
    $bitmap.Save($OutputPath, [System.Drawing.Imaging.ImageFormat]::Png)
  }
  finally {
    $graphics.Dispose()
    $bitmap.Dispose()
  }
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$publicDir = Join-Path $repoRoot 'public'
$iconsDir = Join-Path $publicDir 'icons'
$sourcePath = Join-Path $publicDir 'app-icon-source.png'

if (-not (Test-Path $sourcePath)) {
  throw "No se encontró $sourcePath. Genera primero app-icon-source.png desde app-icon-source.svg."
}

New-Item -ItemType Directory -Force -Path $iconsDir | Out-Null

$sourceImage = [System.Drawing.Image]::FromFile($sourcePath)

try {
  $targets = @(
    @{ Size = 16; Path = (Join-Path $iconsDir 'favicon-16.png') },
    @{ Size = 32; Path = (Join-Path $iconsDir 'favicon-32.png') },
    @{ Size = 48; Path = (Join-Path $iconsDir 'favicon-48.png') },
    @{ Size = 180; Path = (Join-Path $iconsDir 'apple-touch-icon-180.png') },
    @{ Size = 192; Path = (Join-Path $iconsDir 'icon-192.png') },
    @{ Size = 512; Path = (Join-Path $iconsDir 'icon-512.png') },
    @{ Size = 512; Path = (Join-Path $iconsDir 'maskable-icon-512.png') },
    @{ Size = 180; Path = (Join-Path $publicDir 'apple-touch-icon.png') },
    @{ Size = 180; Path = (Join-Path $publicDir 'apple-touch-icon-precomposed.png') }
  )

  foreach ($target in $targets) {
    Save-ResizedPng -SourceImage $sourceImage -Size $target.Size -OutputPath $target.Path
    Write-Host "Generated $($target.Path)"
  }

  Write-Warning 'favicon.ico no se regenera desde PowerShell. Usa ImageMagick o el fichero ya generado del repo si necesitas actualizarlo.'
}
finally {
  $sourceImage.Dispose()
}
