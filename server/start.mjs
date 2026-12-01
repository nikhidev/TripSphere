import express from 'express';
import next from 'next';
import { openDatabase,seed } from './db.mjs';
import { createApi } from './api.mjs';

const port=Number(process.env.PORT||4318);
const host=process.env.HOST||'127.0.0.1';
const demo=process.env.DEMO_MODE!=='0';
if(demo && !['127.0.0.1','localhost','::1'].includes(host)) throw new Error('Demo sign-in requires loopback.');
const database=await openDatabase({url:process.env.DATABASE_URL,path:process.env.TRIPSPHERE_EPHEMERAL==='1'?undefined:'.data/tripsphere'});
await seed(database);
const options={demo,passwords:JSON.parse(process.env.ACCOUNT_PASSWORDS||'{}'),secure:process.env.COOKIE_SECURE==='1',
  registrationEnabled:!!process.env.DATABASE_URL||(['127.0.0.1','localhost','::1'].includes(host)&&process.env.TRIPSPHERE_EPHEMERAL!=='1'),
  processingUrl:process.env.PROCESSING_URL,processingKey:process.env.SERVICE_KEY};
const app=express();
app.disable('x-powered-by');
app.use('/api/v1',createApi(database,options));
if(process.env.API_ONLY!=='1') {
  const ui=next({dev:!process.argv.includes('--production'),hostname:host,port,webpack:true});
  await ui.prepare();
  const handle=ui.getRequestHandler();
  app.use((req,res)=>handle(req,res));
}
const server=app.listen(port,host,()=>console.log('TripSphere listening at http://'+host+':'+port));
function stop() {
  server.close(async()=>{await database.close(); process.exit(0);});
  setTimeout(()=>process.exit(1),10000).unref();
}
process.once('SIGINT',stop);
process.once('SIGTERM',stop);
