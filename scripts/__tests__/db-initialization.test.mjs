import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';

function loadDatabase(createDb) {
  const source = readFileSync(new URL('../../src/db/index.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  runInNewContext(compiled, {
    exports,
    require(name) {
      if (name === '@ima-jin/db') return { createDb };
      if (name === './schema') return {};
      throw new Error('Unexpected database initializer dependency');
    },
  });
  return exports.db;
}

test('route discovery is inert; first actual use initializes once and binds methods', () => {
  let calls = 0;
  const database = { name: 'fixture', select() { return this.name; } };
  const db = loadDatabase(() => { calls += 1; return database; });
  assert.equal(calls, 0);
  assert.equal(db.select(), 'fixture');
  assert.equal(db.select(), 'fixture');
  assert.equal(calls, 1);
});

test('missing configuration fails on use, without substituting a URL; a later valid boot may retry', () => {
  let ready = false;
  let calls = 0;
  const db = loadDatabase((...args) => {
    calls += 1;
    assert.equal(args.length, 1);
    if (!ready) throw new Error('Database not configured');
    return { configured: true };
  });
  assert.equal(calls, 0);
  assert.throws(() => db.configured, /Database not configured/);
  ready = true;
  assert.equal(db.configured, true);
  assert.equal(calls, 2);
});
