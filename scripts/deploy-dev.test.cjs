const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { spawnSync } = require('node:child_process');

const workflow = readFileSync(join(__dirname, '../.github/workflows/deploy-dev.yml'), 'utf8');
const app = 'karaoke';

function runBlocks() {
  return [...workflow.matchAll(/^        run: \|\n((?:^          .*\n?)+)/gm)]
    .map(match => match[1].replace(/^          /gm, ''));
}

test('dev workflow pins the event SHA, serializes deploys and uses only the shared safe helper', () => {
  assert.match(workflow, /group: deploy-dev-karaoke\n  cancel-in-progress: false/);
  assert.match(workflow, /DEPLOY_SHA: \$\{\{ github.sha \}\}/);
  assert.match(workflow, /repository: ima-jin\/imajin-ai\n          ref: main/);
  assert.match(workflow, /sparse-checkout: scripts\n          persist-credentials: false/);
  assert.equal(runBlocks().length, 2);
  assert.doesNotMatch(workflow, /pnpm install|npm run build|drizzle-kit push|run: pm2/);
});

for (const status of [0, 17]) {
  test(`actual workflow shell delegates install/build/restart and propagates status ${status}`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'standalone-dev-workflow-'));
    try {
      mkdirSync(join(dir, `imajin-${app}`));
      mkdirSync(join(dir, '.deploy-tools/scripts'), { recursive: true });
      mkdirSync(join(dir, 'bin'));
      const log = join(dir, 'commands');
      writeFileSync(join(dir, 'bin/git'), '#!/bin/bash\nprintf "git %s\\n" "$*" >> "$CALLS"\n', { mode: 0o755 });
      writeFileSync(join(dir, '.deploy-tools/scripts/deploy-standalone-dev.sh'),
        '#!/bin/bash\nprintf "helper %s\\n" "$*" >> "$CALLS"\nexit "$HELPER_STATUS"\n');
      const result = spawnSync('bash', ['-e', '-c', runBlocks().join('\n').replaceAll('/home/jin/dev', dir)], {
        env: { ...process.env, PATH: `${dir}/bin:${process.env.PATH}`, CALLS: log,
          DEPLOY_SHA: 'reviewed-event-sha', HELPER_STATUS: String(status), GITHUB_WORKSPACE: dir },
        encoding: 'utf8',
      });
      assert.equal(result.status, status, result.stderr);
      assert.deepEqual(readFileSync(log, 'utf8').trim().split('\n'), [
        'git fetch origin main',
        'git merge-base --is-ancestor reviewed-event-sha origin/main',
        'git reset --hard reviewed-event-sha',
        `helper ${dir}/imajin-${app} dev-${app}`,
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

for (const args of [[], ['--dev']]) {
  test(`legacy manual dev entry delegates without pull/install/build: ${JSON.stringify(args)}`, () => {
    const home = mkdtempSync(join(tmpdir(), 'standalone-manual-dev-'));
    try {
      const helper = join(home, 'dev/imajin-ai/scripts');
      mkdirSync(helper, { recursive: true });
      const calls = join(home, 'calls');
      writeFileSync(join(helper, 'deploy-standalone-dev.sh'),
        '#!/bin/bash\nprintf "%s\\n" "$*" > "$CALLS"\nexit 17\n');
      const result = spawnSync('bash', [join(__dirname, 'build.sh'), ...args], {
        env: { ...process.env, HOME: home, CALLS: calls }, encoding: 'utf8',
      });
      assert.equal(result.status, 17, result.stderr);
      assert.equal(readFileSync(calls, 'utf8').trim(), `${join(__dirname, '..')} dev-${app}`);
      assert.equal(result.stdout, '');
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
}
