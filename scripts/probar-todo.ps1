# Corre las pruebas automaticas del gateway y de los 10 microservicios, sin
# Docker ni base de datos. Version para Windows de scripts/probar-todo.sh.
#
#   .\scripts\probar-todo.ps1                       # todo
#   .\scripts\probar-todo.ps1 gateway               # solo algunos
#   .\scripts\probar-todo.ps1 services\auth-service
param([string[]]$Carpetas)

$raiz = Split-Path -Parent $PSScriptRoot
Set-Location $raiz

if (-not $Carpetas -or $Carpetas.Count -eq 0) {
  $Carpetas = @('gateway') + (Get-ChildItem services -Directory -Filter '*-service' | ForEach-Object { "services\$($_.Name)" })
}

$fallidos = @()
foreach ($carpeta in $Carpetas) {
  Write-Host ""
  Write-Host "==================== $carpeta ====================" -ForegroundColor Cyan
  Push-Location $carpeta
  try {
    $ok = $true
    if (-not (Test-Path node_modules)) { npm ci --no-audit --no-fund; $ok = $LASTEXITCODE -eq 0 }
    if ($ok -and (Test-Path prisma)) {
      # Solo genera el cliente para compilar; no se conecta a ninguna base.
      $env:DATABASE_URL = 'postgresql://x:x@localhost:5432/x'
      npx prisma generate | Out-Null
      $ok = $LASTEXITCODE -eq 0
      Remove-Item Env:DATABASE_URL
    }
    if ($ok) { npm test; $ok = $LASTEXITCODE -eq 0 }
    if (-not $ok) { $fallidos += $carpeta }
  } finally {
    Pop-Location
  }
}

Write-Host ""
if ($fallidos.Count -gt 0) {
  Write-Host "FALLARON: $($fallidos -join ', ')" -ForegroundColor Red
  exit 1
}
Write-Host "Todas las pruebas pasaron ($($Carpetas.Count) proyectos)." -ForegroundColor Green
