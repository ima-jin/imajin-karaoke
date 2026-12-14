// Owned by ima-jin/imajin-karaoke; the kernel must not declare this process.
module.exports = {
  apps: [{
    name: 'prod-karaoke',
    cwd: __dirname,
    script: 'node_modules/next/dist/bin/next',
    args: 'start -p 7401',
    interpreter: 'node',
    exec_mode: 'fork',
    env: { PORT: 7401, NODE_ENV: 'production' },
    max_restarts: 10,
    min_uptime: '20s',
    kill_timeout: 15000,
  }],
};
