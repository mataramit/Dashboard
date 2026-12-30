const path = require('path');

module.exports = {
  apps: [
    {
      name: 'astonim-dashboard',
      script: 'node_modules/tsx/dist/cli.mjs',
      args: 'server.ts',
      cwd: __dirname,
      env: {
        NODE_ENV: 'production',
        PORT: '3000',
      },
      autorestart: true,
      max_restarts: 20,
      restart_delay: 3000,
      max_memory_restart: '1G',
      time: true,
    },
    {
      name: 'astonim-wa-bot',
      script: 'server.js',
      cwd: path.join(__dirname, 'wa-bot'),
      env: {
        NODE_ENV: 'production',
        WA_BOT_HOST: '127.0.0.1',
        WA_BOT_PORT: '3010',
      },
      autorestart: true,
      max_restarts: 20,
      restart_delay: 4000,
      max_memory_restart: '300M',
      time: true,
    },
  ],
};
