# (Ré)installe la tâche planifiée « OpeningTierlist » : démarre le serveur vidéo au démarrage du PC,
# même sans session ouverte (S4U : aucun mot de passe enregistré), et la relance en cas d'échec.
# À lancer une fois, dans un PowerShell administrateur : powershell -ExecutionPolicy Bypass -File server\install-task.ps1
$ErrorActionPreference = "Stop"
$start = Join-Path $PSScriptRoot "start.ps1"
$user = "$env:USERDOMAIN\$env:USERNAME"

$action = New-ScheduledTaskAction -Execute "powershell.exe" `
  -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$start`""
$triggers = @(
  (New-ScheduledTaskTrigger -AtStartup),
  # Filet : si le démarrage a raté, l'ouverture de session relance (une seule instance à la fois).
  (New-ScheduledTaskTrigger -AtLogOn -User $user)
)
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType S4U -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask -TaskName "OpeningTierlist" -Description "Serveur video et tunnel de la tier list d'openings" `
  -Action $action -Trigger $triggers -Principal $principal -Settings $settings -Force | Out-Null
Write-Output "Tache OpeningTierlist installee : demarrage du PC, session ouverte ou non."
