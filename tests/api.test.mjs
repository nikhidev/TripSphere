import { after,before,test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { openDatabase,seed } from '../server/db.mjs';
import { createApi } from '../server/api.mjs';

let db,api,one,two,staff;
const day=offset=>new Date(Date.now()+86400000*offset).toISOString().slice(0,10);
const input={roomId:'goa-room',arrival:day(10),departure:day(12),guests:1};
const payment=(holdId,outcome='paid')=>({holdId,outcome,guestNames:['Demo Traveler'],reference:randomUUID()});

before(async ()=>{
  db=await openDatabase({url:process.env.TEST_DATABASE_URL});
  await seed(db);
  api=createApi(db,{demo:true});
  [one,two,staff]=['traveler','guest','manager'].map(()=>request.agent(api));
  for(const [agent,user] of [[one,'traveler'],[two,'guest'],[staff,'manager']]) await agent.post('/auth/login').send({user}).expect(200);
});
after(async()=>{await db?.close();});

test('catalogue and validation, authentication, and role restrictions',async()=>{
  await request(api).get('/properties').query({...input,destination:'goa'}).expect(200).expect(r=>assert.equal(r.body.data.items[0].id,'goa'));
  await request(api).get('/properties').query({...input,arrival:'2027-02-30'}).expect(400);
  await request(api).post('/holds').send(input).expect(401);
  await one.get('/inventory').expect(403);
  await staff.post('/holds').send(input).expect(403);
  await staff.get('/inventory').expect(200).expect(r=>assert.equal(r.body.data.length,8));
});

test('overlapping holds have one winner, duplicate capture is safe, and cancellation releases inventory',async()=>{
  const results=await Promise.all([one.post('/holds').send(input),two.post('/holds').send(input)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
  const won=results.findIndex(r=>r.status===201);
  const [owner,other]=won===0?[one,two]:[two,one];
  const id=results[won].body.data.id;
  const event=payment(id);
  await other.post('/payments/simulator').send(event).expect(404);
  await owner.post('/payments/simulator').send(event).expect(200).expect(r=>assert.equal(r.body.data.status,'confirmed'));
  await owner.post('/payments/simulator').send(event).expect(200);
  await other.get('/bookings').expect(200).expect(r=>assert.equal(r.body.data.length,0));
  await other.post('/bookings/'+id+'/cancel').expect(404);
  await other.post('/holds').send(input).expect(409);
  const edge=await other.post('/holds').send({...input,arrival:input.departure,departure:day(13)}).expect(201);
  await other.post('/payments/simulator').send(payment(edge.body.data.id,'declined')).expect(200);
  const cancelled=await owner.post('/bookings/'+id+'/cancel').expect(200);
  assert.equal(cancelled.body.data.refund,results[won].body.data.total);
  await owner.post('/bookings/'+id+'/cancel').expect(200).expect(r=>assert.deepEqual(r.body.data,cancelled.body.data));
});

test('expired holds and declined payments leave no confirmed reservation',async()=>{
  const data={...input,roomId:'jaipur-room'};
  const {body}=await one.post('/holds').send(data).expect(201);
  await db.query("UPDATE holds SET expires=now()-interval '1 second' WHERE id=$1",[body.data.id]);
  await one.post('/payments/simulator').send(payment(body.data.id)).expect(409);
  const next=await two.post('/holds').send(data).expect(201);
  await two.post('/payments/simulator').send(payment(next.body.data.id,'declined')).expect(200).expect(r=>assert.equal(r.body.data.status,'declined'));
  const bookings=await db.query('SELECT id FROM bookings WHERE id IN ($1,$2)',[body.data.id,next.body.data.id]);
  assert.equal(bookings.rows.length,0);
  await one.post('/holds').send(data).expect(201);
});

test('rotated and revoked sessions cannot be reused',async()=>{
  const agent=request.agent(api);
  const login=await agent.post('/auth/login').send({user:'guest'}).expect(200);
  const original=login.headers['set-cookie'][0].split(';')[0];
  await agent.post('/auth/refresh').expect(200);
  await request(api).get('/auth/me').set('Cookie',original).expect(401);
  await agent.post('/auth/logout').expect(200);
  await agent.get('/auth/me').expect(401);
});

test('a processing outage reports a recoverable error',async()=>{
  const unavailable=createApi(db,{processingUrl:'http://127.0.0.1:1',processingKey:'local'});
  await request(unavailable).get('/properties').query(input).expect(503);
});
