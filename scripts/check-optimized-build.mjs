// Smoke-test the built CLI without touching an existing project or global install.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../dist/bin/codegraph.js', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'codegraph-check-'));
function run(...args) {
  return execFileSync(process.execPath, [cli, ...args], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, CODEGRAPH_TELEMETRY: '0', NO_COLOR: '1' },
    timeout: 120_000,
  });
}
const json = (...args) => JSON.parse(run(...args, '--json'));
const write = (file, data) => writeFileSync(join(root, file), data);

try {
  // Exercise component lookup above the small-project cutoff.
  for (let i = 0; i < 40; i++) write('option' + i + '.h', '#define OPTION_' + i + ' 1\n');
  write('guard.h', [
    '#ifdef CONFIG_UNSET_CHECK',
    'static inline int check_target(void) { return 0; }',
    '#else',
    'extern int check_target(void);',
    '#endif',
    '',
  ].join('\n'));
  write('impl.c', 'int check_target(void) { return 1; }\n');
  write('caller.c', '#include "guard.h"\nint check_entry(void) { return check_target(); }\n');
  run('init', '-y', '--local-only', '.');
  const status = json('status', '.');
  assert.equal(status.index.state, 'complete');
  assert.equal(status.index.pendingRefs, 0);
  assert.equal(status.fileCount, 43);
  const { callees } = json('callees', 'check_entry', '-f', 'caller.c');
  assert.ok(callees.some(c => c.name === 'check_target' && c.filePath === 'impl.c'),
    'Expected check_entry to call the implementation in impl.c');
  write('extra.c', 'int check_added(void) { return 2; }\n');
  run('sync', '.');
  assert.ok(json('query', 'check_added').some(r =>
    r.node.name === 'check_added' && r.node.filePath === 'extra.c'));
  console.log('PASS', run('--version').trim(), 'init, status, C feature guard, callees, sync, query');
} finally {
  rmSync(root, { recursive: true, force: true, maxRetries: 5 });
}
