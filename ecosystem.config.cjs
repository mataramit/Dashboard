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
  ],
};
