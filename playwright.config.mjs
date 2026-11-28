import { defineConfig } from '@playwright/test';
const port=process.env.PREVIEW_PORT||'4321';
const baseURL='http://127.0.0.1:'+port;
export default defineConfig({
  testDir:'./tests/browser', reporter:[['list'],['html',{open:'never'}]],workers:1,
  use:{baseURL,channel:process.env.BROWSER_CHANNEL||undefined},
  webServer:process.env.PREVIEW_PORT?undefined:{
    command:'npm start',port,env:{PORT:port,DEMO_MODE:'1',TRIPSPHERE_EPHEMERAL:'1'},timeout:120000,
  },
});
