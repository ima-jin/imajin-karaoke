# Production deployment

This repository owns `prod-karaoke` on port 7401, with working directory
`/home/jin/prod/imajin-karaoke` and the direct Next listener in
`ecosystem.prod.config.cjs`. The kernel does not build, migrate or start it.
Removing the kernel entry does not stop an existing PM2 process. Kernel deploys
still restart existing non-stopped `prod-*` processes by name (like coffee),
preserving the saved definition. An absent process is started here.

## Deploy and rollback

Use the existing approved production change procedure as the `jin` operator.
Select the reviewed commit/tag in this app checkout with `git fetch origin` and
`git checkout --detach <reviewed-ref>`; never `git pull` on production. Confirm
`git rev-parse HEAD` is the intended reviewed SHA. Keep the existing protected
`.env.local` in this checkout; Next loads it for build and start. Never copy
credentials into an ecosystem file or a command. Node 22, npm, git and PM2 must
be available. Run `bash scripts/deploy-prod.sh` from this checkout.

The script refuses tracked local changes, a missing env file and conflicting
PM2 ownership. It installs this repo's locked dependencies with lifecycle
scripts disabled, builds, starts/reloads only `prod-karaoke` from the local
config, requires an online positive-PID process with the expected cwd/executable,
and persists PM2 state. Any failure exits nonzero; a failed install/build never
reaches the restart. This is a synchronous deploy command, not a new workflow
or a bypass of the existing production approval. Do not use the legacy
`scripts/build.sh` for production; it is not this deployment contract.

No database schema changes or automatic schema push are part of this deploy.
Preserve the existing database and history. Roll back by selecting the reviewed
prior compatible ref and running the same command; never reset database rows.

## Ownership transfer and post-merge verification

Merge this repo's deploy change before the kernel inventory removal. Existing
processes keep serving throughout the kernel config transfer; no PM2 delete,
stop or rename is needed. On the next approved app deploy use the local script
above to retain the name, port and direct listener. A conflicting stored cwd or
executable requires operator inspection; the script never silently replaces it.

After an approved kernel production deploy, run `pm2 pid prod-karaoke` (positive
PID), `pm2 describe prod-karaoke` (online, the cwd and listener above; do not print
its environment), and `curl --max-time 5 -s -o /dev/null -w '%{http_code}' http://127.0.0.1:7401/`
(expected HTTP 200). PM2 online alone is not proof of HTTP readiness. Confirm
the kernel deployment run remains green. These live checks happen after merge,
not from a feature branch. No authenticated request or acting identity is used.

## Local deploy contract tests

Run `node --test scripts/deploy-prod.test.cjs`. Command doubles exercise the
real deploy script without installing packages, contacting a host, reading real
env values, running migrations or changing PM2.
