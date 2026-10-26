$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$nodeCandidates = @()
$systemNode = Get-Command node.exe -ErrorAction SilentlyContinue
if ($systemNode) { $nodeCandidates += $systemNode.Source }
$nodeCandidates += (Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe')

$nodePath = $null
$versionText = $null
foreach ($candidate in $nodeCandidates) {
  if (-not (Test-Path -LiteralPath $candidate)) { continue }
  try {
    $candidateVersion = (& $candidate -p "process.versions.node").Trim()
    $parts = $candidateVersion.Split('.')
    $major = [int]$parts[0]
    $minor = [int]$parts[1]
    if ($major -gt 22 -or ($major -eq 22 -and $minor -ge 5)) {
      $nodePath = $candidate
      $versionText = $candidateVersion
      break
    }
  } catch {}
}

if (-not $nodePath) {
  Write-Host 'Uygun Node.js bulunamadı. Codex masaüstü içinden açıp tekrar dene veya Node.js 22.5+ kur.' -ForegroundColor Red
  Read-Host 'Çıkmak için Enter'
  exit 1
}

Write-Host ('Node.js ' + $versionText + ' bulundu.') -ForegroundColor Green
$readyFile = Join-Path $PSScriptRoot 'data\admin.ready'
if (-not (Test-Path -LiteralPath $readyFile)) {
  Write-Host 'İlk kurulum: Yönetici hesabını oluştur.' -ForegroundColor Green
  $adminEmail = (Read-Host 'Yönetici e-posta adresi').Trim().ToLowerInvariant()
  do {
    Write-Host 'Parolayı yazarken ekranda karakter görünmez; bu normal.' -ForegroundColor DarkGray
    $securePassword = Read-Host 'En az 12 karakterli yönetici parolası' -AsSecureString
    $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
    try {
      $plainPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    } finally {
      [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
    }
    if ($plainPassword.Length -lt 12) { Write-Host 'Parola kısa kaldı. En az 12 karakter yazıp tekrar dene.' -ForegroundColor Red }
  } while ($plainPassword.Length -lt 12)
  $env:SPORHAKKI_ADMIN_EMAIL = $adminEmail
  $env:SPORHAKKI_ADMIN_PASSWORD = $plainPassword
}

& $nodePath .\server.mjs
if ($LASTEXITCODE -ne 0) {
  Write-Host 'Sistem kapandı. Hata mesajını yukarıda kontrol et.' -ForegroundColor Red
  Read-Host 'Çıkmak için Enter'
}
Remove-Item Env:SPORHAKKI_ADMIN_EMAIL -ErrorAction SilentlyContinue
Remove-Item Env:SPORHAKKI_ADMIN_PASSWORD -ErrorAction SilentlyContinue


