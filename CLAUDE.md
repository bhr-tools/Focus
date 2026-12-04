# Focus

Pomodoro timer and time tracker: `focus-server` (Go + SQLite + vanilla JS on the kit) and a
reduced `focus` CLI used by the status-bar widget and the /project skill (tokens of scope
`cli` from `focus login`: keep them working).

Read `~/Dev/bhr-tools/Kit/CONVENTIONS.md` before changing the interface; a fix here is checked in the
other apps.

- Tests: `nix shell nixpkgs#go -c go test ./...`
- e2e (web app and CLI, Playwright from nixpkgs): `sh tests/e2e/run.sh` (`PORT=` to move it)
- Screenshots: `APP=Focus CMD=focus-server SCRIPT=shots-focus.py ~/Dev/bhr-tools/Kit/tools/run.sh <rev|WORK> <port> <dir>`
