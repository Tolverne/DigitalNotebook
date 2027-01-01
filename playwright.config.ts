import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir:'./tests/browser', fullyParallel:false, workers:1, timeout:60000,
  use:{baseURL:'http://127.0.0.1:4173/DigitalNotebook/',viewport:{width:1440,height:900},launchOptions:{
    executablePath:process.env.CHROMIUM_PATH || undefined,
    args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']
  }},
  webServer:[{command:'node scripts/serve-test.mjs',url:'http://127.0.0.1:4173/DigitalNotebook/',reuseExistingServer:false,timeout:15000},{command:'node scripts/classroom-test-server.mjs',url:'http://127.0.0.1:8787/health',reuseExistingServer:false,timeout:45000}]
})
