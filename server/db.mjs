import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import { readFile,mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

export async function openDatabase({url,path}={}) {
  let db;
  if(url) {
    const pool=new pg.Pool({connectionString:url});
    db={query:pool.query.bind(pool),close:pool.end.bind(pool),async transaction(work) {
      const client=await pool.connect();
      try {
        await client.query('BEGIN');
        const result=await work(client);
        await client.query('COMMIT');
        return result;
      } catch(error) {
        await client.query('ROLLBACK');
        throw error;
      } finally { client.release(); }
    }};
  } else {
    if(path) await mkdir(dirname(path),{recursive:true});
    db=new PGlite(path);
  }
  const migration=await readFile(new URL('../db/001.sql',import.meta.url),'utf8');
  await db.transaction(async tx=>{
    await tx.query('SELECT pg_advisory_xact_lock(100)');
    if(url) await tx.query(migration);
    else await tx.exec(migration);
  });
  return db;
}

export async function seed(db) {
  await db.transaction(async tx=>{
    await tx.query("INSERT INTO users VALUES ('traveler','Aarav Rao','traveler'),('guest','Diya Shah','traveler'),('manager','Meera Patel','manager'),('support','Ishan Das','support'),('admin','Riya Sen','admin') ON CONFLICT DO NOTHING");
    await tx.query("INSERT INTO plans VALUES ('flex','Flexible stay',24,25) ON CONFLICT DO NOTHING");
    for(const [id,name,destination,description,rating,price] of [
      ['goa','Palm House Goa','Goa','A coastal retreat near the beaches of South Goa.',49,690000],
      ['kerala','The Backwater Club','Alappuzha','Lakeside verandas and slow mornings in Kerala.',48,840000],
      ['jaipur','Mehr Courtyard','Jaipur','A courtyard stay inspired by the craft and color of Rajasthan.',47,570000],
      ['manali','Pine & Peak Lodge','Manali','A timber lodge framed by Himalayan peaks.',48,620000],
    ]) {
      await tx.query("INSERT INTO properties VALUES ($1,'manager',$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING",[id,name,destination,description,'/stays/'+id+'.jpg',rating]);
      await tx.query("INSERT INTO rooms VALUES ($1,$2,'flex','Signature room',2,$3,true),($4,$2,'flex','Terrace suite',4,$5,true) ON CONFLICT DO NOTHING",[id+'-room',id,price,id+'-suite',price+220000]);
    }
  });
}

export class Problem extends Error {
  constructor(status,message){ super(message); this.status=status; }
}
export const busy=`EXISTS (SELECT 1 FROM holds h LEFT JOIN bookings b ON b.id=h.id
  WHERE h.room_id=r.id AND h.arrival<$2::date AND h.departure>$1::date
  AND (b.status='confirmed' OR (NOT h.used AND h.expires>clock_timestamp())))`;

export function nights({arrival,departure}) {
  const count=(Date.parse(departure)-Date.parse(arrival))/86400000;
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  if(![arrival,departure].every(day=>Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day)
     || arrival<today || count<1 || count>30) throw new Problem(400,'Choose valid future dates for a stay of 1–30 nights.');
  return count;
}

export async function createHold(db,user,input,pricing,seconds) {
  const count=nights(input);
  const {roomId,arrival,departure,guests}=input;
  const room=(await db.query('SELECT nightly FROM rooms WHERE id=$1',[roomId])).rows[0];
  if(!room) throw new Problem(404,'Room not found.');
  const total=await pricing({nightly:room.nightly,arrival,nights:count,guests});
  return db.transaction(async tx=>{
    const current=(await tx.query('SELECT * FROM rooms WHERE id=$1 FOR NO KEY UPDATE',[roomId])).rows[0];
    if(!current?.active || current.capacity<guests || current.nightly!==room.nightly)
      throw new Problem(409,'The room or rate changed. Refresh your search.');
    const {rows}=await tx.query(`SELECT ${busy} AS taken FROM rooms r WHERE id=$3`,[arrival,departure,roomId]);
    if(rows[0].taken) throw new Problem(409,'This room is unavailable for those dates.');
    return (await tx.query(`INSERT INTO holds VALUES ($1,$2,$3,$4,$5,$6,$7,clock_timestamp()+$8*interval '1 second',false)
      RETURNING id,total,expires`,[randomUUID(),roomId,user.id,arrival,departure,guests,total,seconds])).rows[0];
  });
}

export async function pay(db,user,{holdId,guestNames,outcome,reference}) {
  return db.transaction(async tx=>{
    const held=(await tx.query('SELECT * FROM holds WHERE id=$1 AND user_id=$2',[holdId,user.id])).rows[0];
    if(!held) throw new Problem(404,'Hold not found.');
    await tx.query('SELECT id FROM rooms WHERE id=$1 FOR NO KEY UPDATE',[held.room_id]);
    const previous=(await tx.query('SELECT * FROM payments WHERE hold_id=$1 OR reference=$2',[holdId,reference])).rows[0];
    if(previous) {
      if(previous.hold_id!==holdId || previous.reference!==reference || previous.status!==outcome)
        throw new Problem(409,'This payment already has a result.');
      return {id:holdId,status:outcome==='paid'?'confirmed':'declined'};
    }
    const active=(await tx.query('SELECT id FROM holds WHERE id=$1 AND NOT used AND expires>clock_timestamp()',[holdId])).rows[0];
    if(!active) throw new Problem(409,'This hold has expired.');
    if(guestNames.length!==held.guests) throw new Problem(400,'Enter one name per guest.');
    await tx.query('INSERT INTO payments (hold_id,reference,status) VALUES ($1,$2,$3)',[holdId,reference,outcome]);
    await tx.query('UPDATE holds SET used=true WHERE id=$1',[holdId]);
    if(outcome==='declined') return {id:holdId,status:'declined'};
    await tx.query("INSERT INTO bookings (id,status) VALUES ($1,'confirmed')",[holdId]);
    for(const [index,name] of guestNames.entries()) await tx.query('INSERT INTO guests VALUES ($1,$2,$3)',[holdId,index+1,name]);
    await tx.query("INSERT INTO notifications (booking_id,kind) VALUES ($1,'confirmed')",[holdId]);
    return {id:holdId,status:'confirmed'};
  });
}

export async function cancel(db,user,id) {
  return db.transaction(async tx=>{
    const booking=(await tx.query(`SELECT b.status,h.arrival::text,h.total,p.refund,a.cancellation_hours,a.late_fee_percent
      FROM bookings b JOIN holds h ON h.id=b.id JOIN payments p ON p.hold_id=b.id
      JOIN rooms r ON r.id=h.room_id JOIN plans a ON a.id=r.plan_id
      WHERE b.id=$1 AND (h.user_id=$2 OR $3 IN ('support','admin')) FOR UPDATE OF b`,[id,user.id,user.role])).rows[0];
    if(!booking) throw new Problem(404,'Booking not found.');
    if(booking.status==='cancelled') return {id,status:'cancelled',refund:booking.refund};
    const remaining=Date.parse(booking.arrival+'T14:00:00+05:30')-Date.now();
    if(remaining<=0) throw new Problem(409,'This booking has reached check-in.');
    const fee=remaining<booking.cancellation_hours*3600000 ? Math.round(booking.total*booking.late_fee_percent/100) : 0;
    const refund=booking.total-fee;
    await tx.query("UPDATE bookings SET status='cancelled' WHERE id=$1",[id]);
    await tx.query('UPDATE payments SET refund=$2 WHERE hold_id=$1',[id,refund]);
    await tx.query("INSERT INTO notifications (booking_id,kind) VALUES ($1,'cancelled')",[id]);
    return {id,status:'cancelled',refund};
  });
}
