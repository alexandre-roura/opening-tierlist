# Lancé par la tâche planifiée « OpeningTierlist » au démarrage du PC (fenêtre cachée, session ouverte ou non).
# server/supervise.mjs garde en vie le serveur vidéo et le tunnel. Installation : server/install-task.ps1.
Set-Location (Split-Path -Parent $PSScriptRoot)
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { $node = "C:\Program Files\nodejs\node.exe" }
& $node server/supervise.mjs
exit $LASTEXITCODE
