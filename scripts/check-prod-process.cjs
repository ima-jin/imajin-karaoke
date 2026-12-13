// Consume PM2's secret-bearing JSON in memory; output only a fixed diagnostic.
const { resolve } = require('node:path');
const app = require('../ecosystem.prod.config.cjs').apps[0];
let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => { raw += chunk; });
process.stdin.on('end', () => {
  try {
    const mode = process.argv[2];
    if (!['preflight', 'online'].includes(mode)) throw new Error('Invalid validation mode');
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) throw new Error('Invalid process list');
    const matches = list.filter(proc => proc.name === app.name);
    if (matches.length > 1 || (mode === 'online' && matches.length !== 1)) throw new Error('Unexpected process count');
    for (const proc of matches) {
      if (proc.pm2_env?.pm_cwd !== app.cwd
        || proc.pm2_env?.pm_exec_path !== resolve(app.cwd, app.script)) throw new Error('Unexpected process owner');
      if (mode === 'online' && (proc.pm2_env.status !== 'online'
        || !Number.isSafeInteger(proc.pid) || proc.pid <= 0)) throw new Error('Process not online');
    }
  } catch {
    console.error('Production PM2 ownership/status invalid; inspect name, cwd and direct listener before retrying.');
    process.exitCode = 1;
  }
});
