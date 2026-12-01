import express from 'express';
import { createHash,randomBytes,randomUUID,scrypt,timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { z,ZodError } from 'zod';
import { busy,cancel,createHold,nights,pay,Problem } from './db.mjs';
import { processing } from './processing.mjs';

const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const stay=z.object({arrival:date,departure:date,guests:z.coerce.number().int().min(1).max(4)});
const uuid=z.string().uuid();
const account=z.enum(['traveler','guest','manager','support','admin']);
const username=z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9_-]{2,31}$/);
const registration=z.object({user:username,name:z.string().trim().min(1).max(80),password:z.string().min(12).max(128)});
const derivePassword=promisify(scrypt);
const passwordOptions={N:32768,r:8,p:3,maxmem:64*1024*1024};
const digest=value=>createHash('sha256').update(value).digest('hex');
const readToken=req=>/(?:^|;\s*)trip_session=([\w-]{43})(?:;|$)/.exec(req.headers.cookie||'')?.[1];

export function createApi(db,{demo=false,passwords={},secure=false,quoteSeconds=300,processingUrl,processingKey,registrationEnabled=true}={}) {
  const api=express();
  const processor=processing(processingUrl,processingKey);
  const cookie={httpOnly:true,secure,sameSite:'strict',path:'/',maxAge:43200000};
  const loginAttempts=new Map();
  let requests=0,errors=0,authMinute=0,authWork=0;
  api.disable('x-powered-by');
  api.use((req,res,next)=>{
    const id=randomUUID();
    req.requestId=id;
    requests++;
    res.set({'X-Request-ID':id,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.on('finish',()=>{
      if(res.statusCode>=500) errors++;
      if(process.env.REQUEST_LOGS==='1') console.log(JSON.stringify({id,method:req.method,path:req.route?.path,status:res.statusCode}));
    });
    if(!['GET','HEAD','OPTIONS'].includes(req.method) && req.headers.origin) {
      try {
        if(new URL(req.headers.origin).host!==req.headers.host) throw new Error();
      } catch { return next(new Problem(403,'Cross-origin request rejected.')); }
    }
    next();
  });
  api.use(express.json({limit:'16kb'}));
  const send=(res,data,status=200)=>res.status(status).json({data});
  async function requireUser(req,res,next) {
    const token=readToken(req);
    if(!token) throw new Problem(401,'Sign in to continue.');
    req.user=(await db.query(`SELECT u.id,u.name,u.role FROM users u JOIN sessions s ON s.user_id=u.id
      WHERE s.token=$1 AND s.expires>now()`,[digest(token)])).rows[0];
    if(!req.user) throw new Problem(401,'Your session has expired. Sign in again.');
    next();
  }
  const traveler=(req,res,next)=>req.user.role==='traveler' ? next() : next(new Problem(403,'A traveler account is required.'));
  const staff=(req,res,next)=>['manager','admin'].includes(req.user.role) ? next() : next(new Problem(403,'Property staff access is required.'));
  async function session(req,res,user) {
    const token=randomBytes(32).toString('base64url');
    await db.transaction(async tx=>{
      const previous=readToken(req);
      if(previous) await tx.query('DELETE FROM sessions WHERE token=$1',[digest(previous)]);
      await tx.query("INSERT INTO sessions VALUES ($1,$2,now()+interval '12 hours')",[digest(token),user.id]);
    });
    res.cookie('trip_session',token,cookie);
    send(res,user);
  }

  api.get('/health',(req,res)=>send(res,{status:'ok'}));
  api.get('/ready',async (req,res)=>{await db.query('SELECT 1'); send(res,{status:'ready'});});
  api.get('/metrics',(req,res)=>res.type('text/plain').send('tripsphere_http_requests_total '+requests+'\ntripsphere_http_errors_total '+errors+'\n'));
  api.get('/config',(req,res)=>send(res,{demo,registrationEnabled,payment:'simulator'}));
  function limitAuth(key,limit) {
    const minute=Math.floor(Date.now()/60000);
    if(minute!==authMinute) {
      loginAttempts.clear();
      authMinute=minute;
      authWork=0;
    }
    const count=(loginAttempts.get(key)||0)+1;
    if(count>limit||authWork>=120) throw new Problem(429,'Too many attempts. Try again in a minute.');
    loginAttempts.set(key,count);
    authWork++;
  }
  api.post('/auth/register',async (req,res)=>{
    if(!registrationEnabled) throw new Problem(503,'Account registration is unavailable.');
    const {user,name,password}=registration.parse(req.body);
    limitAuth('registration',12);
    const salt=randomBytes(16).toString('hex');
    const hash=(await derivePassword(password,salt,64,passwordOptions)).toString('hex');
    const created=await db.transaction(async tx=>{
      const result=await tx.query("INSERT INTO users (id,name,role) VALUES ($1,$2,'traveler') ON CONFLICT DO NOTHING RETURNING id,name,role",[user,name]);
      if(!result.rows[0]) throw new Problem(409,'That username is unavailable.');
      await tx.query('INSERT INTO traveler_credentials (user_id,salt,password_hash) VALUES ($1,$2,$3)',[user,salt,hash]);
      return result.rows[0];
    });
    await session(req,res,created);
  });
  api.post('/auth/login',async (req,res)=>{
    const {user,password}=z.object({user:username,password:z.string().max(128).optional()}).parse(req.body);
    const seeded=account.safeParse(user).success;
    if(!demo||!seeded) {
      limitAuth('login:'+user,12);
      let verified;
      if(seeded) {
        const expected=Object.hasOwn(passwords,user)?passwords[user]:undefined;
        verified=typeof expected==='string' && expected.length>=16 && timingSafeEqual(Buffer.from(digest(expected)),Buffer.from(digest(password||'')));
      } else {
        const record=(await db.query('SELECT salt,password_hash FROM traveler_credentials WHERE user_id=$1',[user])).rows[0];
        const hash=await derivePassword(password||'',record?.salt||'00000000000000000000000000000000',64,passwordOptions);
        verified=!!record && timingSafeEqual(hash,Buffer.from(record.password_hash,'hex'));
      }
      if(!verified) throw new Problem(401,'Invalid account or password.');
    }
    const found=(await db.query('SELECT id,name,role FROM users WHERE id=$1',[user])).rows[0];
    if(!found) throw new Problem(401,'Invalid account or password.');
    await session(req,res,found);
  });
  api.get('/auth/me',requireUser,(req,res)=>send(res,req.user));
  api.post('/auth/refresh',requireUser,(req,res)=>session(req,res,req.user));
  api.post('/auth/logout',requireUser,async (req,res)=>{
    await db.query('DELETE FROM sessions WHERE token=$1',[digest(readToken(req))]);
    res.clearCookie('trip_session',{path:'/',httpOnly:true,sameSite:'strict',secure});
    send(res,{signedOut:true});
  });

  api.get('/properties',async (req,res)=>{
    const {arrival,departure,guests,destination,max,page}=stay.extend({
      destination:z.string().trim().max(80).default(''),max:z.coerce.number().int().positive().max(100000000).default(100000000),
      page:z.coerce.number().int().min(1).max(1000).default(1),
    }).parse(req.query);
    nights({arrival,departure});
    const {rows}=await db.query(`SELECT p.id,p.name,p.destination,p.description,p.image,p.rating,
      min(r.nightly)::int AS nightly,count(*)::int AS room_count FROM properties p JOIN rooms r ON r.property_id=p.id
      WHERE r.active AND r.capacity >= $3 AND strpos(lower(p.destination || ' ' || p.name),lower($4))>0
      AND r.nightly <= $5 AND NOT ${busy} GROUP BY p.id ORDER BY p.rating DESC,p.id LIMIT 100`,
      [arrival,departure,guests,destination,max]);
    const ranked=await processor.rank(rows);
    send(res,{items:ranked.slice((page-1)*12,page*12),page,total:ranked.length});
  });
  api.get('/properties/:id/rooms',async (req,res)=>{
    const {arrival,departure,guests}=stay.parse(req.query);
    nights({arrival,departure});
    const {rows}=await db.query(`SELECT r.id,r.name,r.capacity,r.nightly,p.name AS plan,p.cancellation_hours,p.late_fee_percent
      FROM rooms r JOIN plans p ON p.id=r.plan_id WHERE r.property_id=$4 AND r.active AND r.capacity >= $3
      AND NOT ${busy} ORDER BY r.nightly`,[arrival,departure,guests,req.params.id]);
    send(res,rows);
  });
  api.post('/holds',requireUser,traveler,async (req,res)=>{
    const input=stay.extend({roomId:z.string().max(80)}).parse(req.body);
    send(res,await createHold(db,req.user,input,processor.quote,quoteSeconds),201);
  });
  api.post('/payments/simulator',requireUser,traveler,async (req,res)=>{
    const input=z.object({holdId:uuid,reference:uuid,outcome:z.enum(['paid','declined']),
      guestNames:z.array(z.string().trim().min(1).max(100)).min(1).max(4)}).parse(req.body);
    send(res,await pay(db,req.user,input));
  });
  api.get('/bookings',requireUser,async (req,res)=>{
    const {rows}=await db.query(`SELECT b.id,b.status,h.arrival::text,h.departure::text,h.total,p.refund,r.name AS room,
      a.name AS property,a.destination FROM bookings b JOIN holds h ON h.id=b.id JOIN payments p ON p.hold_id=b.id
      JOIN rooms r ON r.id=h.room_id JOIN properties a ON a.id=r.property_id
      WHERE h.user_id=$1 OR ($2='manager' AND a.manager_id=$1) OR $2 IN ('support','admin') ORDER BY b.created_at DESC LIMIT 100`,
      [req.user.id,req.user.role]);
    send(res,rows);
  });
  api.post('/bookings/:id/cancel',requireUser,async (req,res)=>send(res,await cancel(db,req.user,uuid.parse(req.params.id))));
  api.get('/inventory',requireUser,staff,async (req,res)=>{
    const {rows}=await db.query(`SELECT r.id,r.name,r.active,r.capacity,r.nightly,p.name AS property FROM rooms r
      JOIN properties p ON p.id=r.property_id WHERE p.manager_id=$1 OR $2='admin' ORDER BY p.name,r.nightly`,[req.user.id,req.user.role]);
    send(res,rows);
  });
  api.patch('/inventory/:id',requireUser,staff,async (req,res)=>{
    const input=z.object({active:z.boolean()}).parse(req.body);
    const {rows}=await db.query(`UPDATE rooms r SET active=$2 FROM properties p WHERE r.id=$1 AND p.id=r.property_id
      AND (p.manager_id=$3 OR $4='admin') RETURNING r.id,r.active`,[req.params.id,input.active,req.user.id,req.user.role]);
    if(!rows.length) throw new Problem(404,'Room not found.');
    send(res,rows[0]);
  });
  api.use((req,res,next)=>next(new Problem(404,'Endpoint not found.')));
  api.use((error,req,res,next)=>{
    const status=error instanceof ZodError ? 400 : error instanceof Problem ? error.status :
      error.type==='entity.parse.failed' ? 400 : error.type==='entity.too.large' ? 413 : error.code==='23505' ? 409 : 500;
    if(status===500) console.error(JSON.stringify({id:req.requestId,error:error.code||error.name}));
    const message=error instanceof Problem ? error.message : status===400 ? 'Check the request fields.' :
      status===413 ? 'Request body is too large.' : status===409 ? 'The request conflicts with an existing record.' : 'Something went wrong.';
    res.status(status).json({error:{message,requestId:req.requestId}});
  });
  return api;
}
