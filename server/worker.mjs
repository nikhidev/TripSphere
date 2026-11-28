import { Queue,Worker } from 'bullmq';
import nodemailer from 'nodemailer';
import { openDatabase } from './db.mjs';

const redisUrl=new URL(process.env.REDIS_URL);
const connection={host:redisUrl.hostname,port:Number(redisUrl.port||6379),maxRetriesPerRequest:null};
const db=await openDatabase({url:process.env.DATABASE_URL});
const mail=nodemailer.createTransport(process.env.SMTP_URL);
const queue=new Queue('notifications',{connection});
const worker=new Worker('notifications',async job=>{
  const {id,kind}=job.data;
  await db.transaction(async tx=>{
    const {rows}=await tx.query(`SELECT n.delivered_at,h.user_id FROM notifications n
      JOIN holds h ON h.id=n.booking_id WHERE n.booking_id=$1 AND n.kind=$2 FOR UPDATE OF n`,[id,kind]);
    if(!rows.length||rows[0].delivered_at) return;
    await mail.sendMail({from:'reservations@tripsphere.test',to:rows[0].user_id+'@tripsphere.test',
      subject:'TripSphere reservation '+kind,text:'Reservation '+id+' was '+kind+'. Sign in to view your itinerary.',
      messageId:'<'+id+'.'+kind+'@tripsphere.test>'});
    await tx.query('UPDATE notifications SET delivered_at=now() WHERE booking_id=$1 AND kind=$2',[id,kind]);
  });
},{connection});
worker.on('failed',(job,error)=>console.error(JSON.stringify({job:job?.id,error:error.code||error.name})));
worker.on('error',error=>console.error(JSON.stringify({worker:error.code||error.name})));
let scanning=false;
async function scan() {
  if(scanning) return;
  scanning=true;
  try {
    const {rows}=await db.query('SELECT booking_id,kind FROM notifications WHERE delivered_at IS NULL ORDER BY created_at LIMIT 100');
    for(const row of rows) await queue.add('email',{id:row.booking_id,kind:row.kind},{
      jobId:row.booking_id+'-'+row.kind,attempts:5,backoff:{type:'exponential',delay:2000},removeOnComplete:500,
    });
  } catch(error) { console.error(JSON.stringify({scanner:error.code||error.name})); }
  finally { scanning=false; }
}
const timer=setInterval(scan,5000);
await scan();
async function stop() {
  clearInterval(timer);
  await worker.close();
  await queue.close();
  await db.close();
}
process.once('SIGTERM',stop);
process.once('SIGINT',stop);
