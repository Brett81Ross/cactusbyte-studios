import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./tests',testMatch:'*.spec.ts',workers:1,retries:0,
 reporter:[['list']],
 use:{baseURL:'http://127.0.0.1:3000',launchOptions:{executablePath:process.env.SLB103_CHROMIUM_PATH,args:JSON.parse(process.env.SLB103_CHROMIUM_ARGS||'["--no-sandbox"]')},screenshot:'off',trace:'off'},
 projects:[{name:'offline-chromium',use:{browserName:'chromium'}}],
});
