# Agenda a coleta do Radar4Gamers no Windows (alternativa ao GitHub Actions, ex.: PC da loja).
# Roda 2x por dia: coleta, faz commit e push dos dados (o push dispara o deploy do site).
# Uso (PowerShell, na pasta do projeto):  .\scripts\agendar-windows.ps1
# Para remover:  Unregister-ScheduledTask -TaskName "Radar4Gamers - coleta" -Confirm:$false

$ErrorActionPreference = 'Stop'
$projeto = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node).Source
$git = (Get-Command git).Source

$script = @"
Set-Location '$projeto'
& '$node' coletor/coletar.mjs *>> coleta.log
& '$git' add web/data
& '$git' commit -m "dados: coleta local `$(Get-Date -Format 'dd/MM/yyyy HH:mm')" *>> coleta.log
& '$git' pull --rebase -X theirs origin main *>> coleta.log
& '$git' push *>> coleta.log
"@
$arq = Join-Path $projeto 'scripts\coleta-local.ps1'
Set-Content -Path $arq -Value $script -Encoding UTF8

$acao = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$arq`""
$gatilhos = @(
  New-ScheduledTaskTrigger -Daily -At 08:30
  New-ScheduledTaskTrigger -Daily -At 18:30
)
$cfg = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 1)
Register-ScheduledTask -TaskName 'Radar4Gamers - coleta' -Action $acao -Trigger $gatilhos -Settings $cfg -Description 'Coleta preços do Radar4Gamers e publica' -Force | Out-Null
Write-Host "Tarefa 'Radar4Gamers - coleta' criada (08:30 e 18:30). Log em $projeto\coleta.log"
