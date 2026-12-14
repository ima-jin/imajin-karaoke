const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, rmSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { tmpdir } = require('node:os');
const { spawnSync } = require('node:child_process');
const source = resolve(__dirname, '..');
const app = require('../ecosystem.prod.config.cjs').apps[0];

test('repo owns the unchanged direct listener, port and shutdown policy', () => {
  assert.equal(app.name, 'prod-karaoke');
  assert.equal(app.cwd, source);
  assert.equal(app.script, 'node_modules/next/dist/bin/next');
  assert.equal(app.args, 'start -p 7401');
  assert.equal(app.env.PORT, 7401);
  assert.equal(app.interpreter, 'node');
  assert.equal(app.env.NODE_ENV, 'production');
  assert.equal(app.kill_timeout, 15000);
  assert.equal(app.max_restarts, 10);
  assert.equal(app.min_uptime, '20s');
});

for (const scenario of ['absent', 'online', 'missing', 'duplicate', 'wrong-cwd', 'wrong-exec', 'stopped', 'zero-pid', 'invalid-json', 'invalid-list', 'bad-mode']) {
  test(`process validation: ${scenario}`, () => {
    const proc = { name: app.name, pid: 123, pm2_env: {
      pm_cwd: app.cwd, pm_exec_path: resolve(app.cwd, app.script), status: 'online',
      privateFixture: 'must-not-be-printed',
    } };
    if (scenario === 'wrong-cwd') proc.pm2_env.pm_cwd = '/other';
    if (scenario === 'wrong-exec') proc.pm2_env.pm_exec_path = '/other/npm';
    if (scenario === 'stopped') proc.pm2_env.status = 'stopped';
    if (scenario === 'zero-pid') proc.pid = 0;
    let list = scenario === 'duplicate' ? [proc, proc] : [proc];
    if (['absent', 'missing'].includes(scenario)) list = [];
    const mode = scenario === 'absent' ? 'preflight' : scenario === 'bad-mode' ? 'invalid' : 'online';
    const input = scenario === 'invalid-json' ? '{' : JSON.stringify(scenario === 'invalid-list' ? {} : list);
    const result = spawnSync(process.execPath, [join(source, 'scripts/check-prod-process.cjs'), mode], { input, encoding: 'utf8' });
    assert.equal(result.status, ['absent', 'online'].includes(scenario) ? 0 : 1);
    assert.doesNotMatch(result.stdout + result.stderr, /must-not-be-printed/);
  });
}

for (const scenario of ['start', 'reload', 'env-missing', 'dirty', 'git-failure', 'ownership-failure', 'install-failure', 'build-failure', 'restart-failure', 'status-failure', 'save-failure', 'bad-argument']) {
  test(`real deploy command: ${scenario}`, () => {
    const root = mkdtempSync(join(tmpdir(), 'app-prod-deploy-'));
    try {
      mkdirSync(join(root, 'scripts'));
      mkdirSync(join(root, 'bin'));
      for (const file of ['scripts/deploy-prod.sh', 'ecosystem.prod.config.cjs']) copyFileSync(join(source, file), join(root, file));
      // Stub the separately tested validator, never bypassed in production.
      writeFileSync(join(root, 'scripts/check-prod-process.cjs'), `let input=''; process.stdin.on('data', c=>input+=c); process.stdin.on('end',()=>{if(process.env.FAIL_MODE===process.argv[2])process.exitCode=1;});`);
      if (scenario !== 'env-missing') writeFileSync(join(root, '.env.local'), '');
      const mock = `#!/bin/bash
printf '%s %s\\n' "\${0##*/}" "$*" >> "$CALLS"
case "\${0##*/} $*" in
  'git status --porcelain --untracked-files=no')
    [ "$SCENARIO" = git-failure ] && exit 1
    [ "$SCENARIO" = dirty ] && printf ' M tracked\\n'
    exit 0 ;;
  'npm ci --ignore-scripts') [ "$SCENARIO" != install-failure ] ;;
  'npm run build') [ "$SCENARIO" != build-failure ] ;;
  'pm2 jlist') printf '[]\\n' ;;
  'pm2 startOrReload ecosystem.prod.config.cjs --only prod-karaoke') [ "$SCENARIO" != restart-failure ] ;;
  'pm2 save') [ "$SCENARIO" != save-failure ] ;;
  *) exit 99 ;;
esac
`;
      for (const cmd of ['git', 'npm', 'pm2']) writeFileSync(join(root, 'bin', cmd), mock, { mode: 0o755 });
      const result = spawnSync('/bin/bash', ['scripts/deploy-prod.sh', ...(scenario === 'bad-argument' ? ['--ignore'] : [])], {
        cwd: root, encoding: 'utf8', env: { ...process.env, PATH: `${root}/bin:${process.env.PATH}`, CALLS: join(root, 'calls'), SCENARIO: scenario,
          FAIL_MODE: scenario === 'ownership-failure' ? 'preflight' : scenario === 'status-failure' ? 'online' : '' },
      });
      const success = ['start', 'reload'].includes(scenario);
      assert.equal(result.status === 0, success, result.stdout + result.stderr);
      const calls = require('node:fs').existsSync(join(root, 'calls')) ? readFileSync(join(root, 'calls'), 'utf8') : '';
      if (success) {
        assert.match(calls, /npm ci --ignore-scripts\nnpm run build\npm2 startOrReload ecosystem.prod.config.cjs --only prod-karaoke\npm2 jlist\npm2 save/);
      } else if (scenario !== 'save-failure') {
        assert.doesNotMatch(calls, /pm2 save/);
      }
      if (['env-missing', 'dirty', 'git-failure', 'ownership-failure', 'install-failure', 'build-failure', 'bad-argument'].includes(scenario)) {
        assert.doesNotMatch(calls, /pm2 startOrReload/);
      }
      assert.doesNotMatch(calls, /git pull|drizzle|imajin-ai|--force|restart all/);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
}
