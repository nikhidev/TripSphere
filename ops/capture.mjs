import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
const baseURL=process.env.PREVIEW_URL||'http://127.0.0.1:4318';
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined});
const page=await browser.newPage({viewport:{width:1440,height:1040}});
page.on('pageerror',e=>console.error(e.message));
page.on('response',r=>{if(r.status()>=400&&r.url().includes('/_next/')) console.error(r.status(),r.url());});
try {
  await page.goto(baseURL);
  await page.getByRole('heading',{name:'Palm House Goa'}).waitFor({timeout:15000});
  await page.evaluate(()=>Promise.all(Array.from(document.images,img=>img.decode())));
  await mkdir('output/evidence',{recursive:true});
  await page.screenshot({path:'output/evidence/explore.png',fullPage:true});
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('dialog').getByLabel('Account').selectOption('manager');
  await page.getByRole('dialog').getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('button',{name:'Meera Patel'}).waitFor();
  await page.getByRole('button',{name:'Staff portal'}).click();
  await page.getByRole('button',{name:'Pause availability'}).first().waitFor();
  await page.getByText('Loading reservations…').waitFor({state:'hidden'});
  await page.screenshot({path:'output/evidence/staff-portal.png',fullPage:true});
} finally { await browser.close(); }
