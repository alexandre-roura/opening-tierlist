# Lancé par la tâche planifiée « OpeningTierlist » à l'ouverture de session (fenêtre cachée).
# server/supervise.mjs garde en vie le serveur vidéo et le tunnel.
Set-Location (Split-Path -Parent $PSScriptRoot)
& node server/supervise.mjs
