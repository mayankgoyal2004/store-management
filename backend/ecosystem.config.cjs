module.exports = {
  apps: [
    {
      name: "store-erp-backend",
      script: "./.deploy/src/bin/www.js",
      cwd: __dirname,
      interpreter: process.execPath,

      out_file: "./.pm2-logs/backend.out.log",
      error_file: "./.pm2-logs/backend.err.log",

      exec_mode: "fork",
      instances: 1,

      autorestart: true,
      watch: false,
      max_memory_restart: "1G",

      env: {
        NODE_ENV: "development",
      },

      env_production: {
        NODE_ENV: "production",
      },
    }
  ],
};
