'use client';

import { FormEvent, useState } from 'react';
import { QueryClient,QueryClientProvider,useQuery,useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';

type User={id:string; name:string; role:string};
type Stay={id:string; name:string; destination:string; description:string; image:string; rating:number; nightly:number; room_count:number};
type Room={id:string; name:string; capacity:number; nightly:number; plan:string; active:boolean; property:string};
type Booking={id:string; property:string; room:string; destination:string; arrival:string; departure:string; status:string; total:number; refund:number};
type Hold={id:string; total:number; expires:string};
const money=(value:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:value%100?2:0}).format(value/100);
const day=(offset:number)=>new Date(Date.now()+offset*86400000).toISOString().slice(0,10);
const accounts=[['traveler','Traveler'],['guest','Second traveler'],['manager','Property manager'],['support','Support agent'],['admin','Administrator']];
const searchSchema=z.object({arrival:z.string().min(1),departure:z.string().min(1)}).refine(data=>data.departure>data.arrival,'Check-out must follow check-in.');

async function api<T>(path:string,method='GET',body?:unknown):Promise<T> {
  const response=await fetch('/api/v1'+path,{method,headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});
  const json=await response.json();
  if(!response.ok) throw new Error(json.error?.message||'Request failed.');
  return json.data;
}

export default function Page() {
  const [client]=useState(()=>new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}}));
  return <QueryClientProvider client={client}><Travel /></QueryClientProvider>;
}

function Travel() {
  const query=useQueryClient();
  const [tab,setTab]=useState<'explore'|'trips'|'portal'>('explore');
  const [form,setForm]=useState({destination:'',arrival:day(7),departure:day(10),guests:'2',max:''});
  const [criteria,setCriteria]=useState(form);
  const [stay,setStay]=useState<Stay|null>(null);
  const [selection,setSelection]=useState<{room:Room;hold:Hold;reference:string;guests:number}|null>(null);
  const [names,setNames]=useState<string[]>([]);
  const [signin,setSignin]=useState(false);
  const [password,setPassword]=useState('');
  const [account,setAccount]=useState('traveler');
  const [requestedAccountMode,setAccountMode]=useState<'personal'|'create'|'staff'|null>(null);
  const [username,setUsername]=useState('');
  const [displayName,setDisplayName]=useState('');
  const [message,setMessage]=useState('');
  const [working,setWorking]=useState(false);
  const user=useQuery({queryKey:['user'],queryFn:()=>api<User>('/auth/me').catch(()=>null)}).data;
  const config=useQuery({queryKey:['config'],queryFn:()=>api<{demo:boolean;registrationEnabled:boolean}>('/config')}).data;
  const accountMode=requestedAccountMode??(config&&!config.registrationEnabled?'staff':config?.demo?'staff':'personal');
  const params=new URLSearchParams({arrival:criteria.arrival,departure:criteria.departure,guests:criteria.guests});
  const search=new URLSearchParams(params);
  search.set('destination',criteria.destination);
  if(criteria.max) search.set('max',String(Number(criteria.max)*100));
  const results=useQuery({queryKey:['properties',search.toString()],queryFn:()=>api<{items:Stay[];total:number}>('/properties?'+search)});
  const rooms=useQuery({queryKey:['rooms',stay?.id,params.toString()],queryFn:()=>api<Room[]>('/properties/'+stay?.id+'/rooms?'+params),enabled:!!stay});
  const bookings=useQuery({queryKey:['bookings',user?.id],queryFn:()=>api<Booking[]>('/bookings'),enabled:!!user&&tab!=='explore'});
  const inventory=useQuery({queryKey:['inventory',user?.id],queryFn:()=>api<Room[]>('/inventory'),enabled:!!user&&tab==='portal'&&['manager','admin'].includes(user.role)});
  const refresh=()=>query.invalidateQueries({predicate:item=>['properties','rooms','bookings','inventory','user'].includes(String(item.queryKey[0]))});
  async function perform(work:()=>Promise<void>) {
    setMessage(''); setWorking(true);
    try { await work(); }
    catch(error) { setMessage(error instanceof Error ? error.message : 'Something went wrong.'); }
    finally { setWorking(false); }
  }
  function navigate(value:typeof tab) {
    setTab(value);setStay(null);setMessage('');
    if(value!=='explore'&&!user) setSignin(true);
  }
  function submitSearch(event:FormEvent) {
    event.preventDefault();
    const checked=searchSchema.safeParse(form);
    if(!checked.success) {setMessage(checked.error.issues[0].message);return;}
    setMessage('');setCriteria({...form});setStay(null);
  }
  function checkout(room:Room) {
    if(!user) {setSignin(true);return;}
    void perform(async()=>{
      const guests=Number(criteria.guests);
      const hold=await api<Hold>('/holds','POST',{roomId:room.id,arrival:criteria.arrival,departure:criteria.departure,guests});
      setSelection({room,hold,reference:crypto.randomUUID(),guests});
      setNames(Array.from({length:guests},(_,index)=>index===0?user.name:''));
    });
  }
  function complete(outcome:'paid'|'declined') {
    if(!selection) return;
    void perform(async()=>{
      const result=await api<{status:string}>('/payments/simulator','POST',{
        holdId:selection.hold.id,reference:selection.reference,guestNames:names,outcome,
      });
      setSelection(null);
      if(result.status==='confirmed') {setStay(null);setTab('trips');}
      setMessage(result.status==='confirmed'?'Booking confirmed. Your itinerary is ready.':'Sandbox payment declined. The room hold has been released.');
      await refresh();
    });
  }
  return <>
    <header className="nav"><div className="shell nav-inner">
      <button className="brand" onClick={()=>navigate('explore')}><span className="brand-icon">✦</span> TripSphere</button>
      <nav aria-label="Main navigation">
        <button className={tab==='explore'?'current':''} onClick={()=>navigate('explore')}>Explore</button>
        <button className={tab==='trips'?'current':''} onClick={()=>navigate('trips')}>My trips</button>
        <button className={tab==='portal'?'current':''} onClick={()=>navigate('portal')}>Staff portal</button>
      </nav>
      <button className="outline account" onClick={()=>setSignin(true)}>{user?user.name:'Sign in'}</button>
    </div></header>
    <main>
    {tab==='explore'&&<>
      <section className="hero"><div className="shell hero-content">
        <p className="eyebrow">CURATED STAYS ACROSS INDIA</p>
        <h1>Find your next<br/><em>great escape.</em></h1>
        <p>From quiet coastlines to the Himalayan foothills, discover a stay worth the journey.</p>
      </div></section>
      <div className="shell">
        <form className="search" onSubmit={submitSearch}>
          <label>Destination<input placeholder="Where to?" value={form.destination} onChange={e=>setForm({...form,destination:e.target.value})}/></label>
          <label>Check-in<input type="date" required value={form.arrival} onChange={e=>setForm({...form,arrival:e.target.value})}/></label>
          <label>Check-out<input type="date" required value={form.departure} onChange={e=>setForm({...form,departure:e.target.value})}/></label>
          <label>Guests<select value={form.guests} onChange={e=>setForm({...form,guests:e.target.value})}>{[1,2,3,4].map(n=><option key={n} value={n}>{n} {n===1?'guest':'guests'}</option>)}</select></label>
          <button className="primary" type="submit">Search stays</button>
        </form>
        <section className="catalog">
          <div className="section-head"><div><h2>{criteria.destination?'Stays in '+criteria.destination:'Explore our stays'}</h2><p>{results.data ? results.data.total+' available '+(results.data.total===1?'stay':'stays') : 'Find a room for your travel dates'}</p></div>
          <label className="budget">Nightly budget<select value={form.max} onChange={e=>{const max=e.target.value;setForm({...form,max});setCriteria({...criteria,max});}}><option value="">Any price</option><option value="7000">Up to ₹7,000</option><option value="9000">Up to ₹9,000</option><option value="12000">Up to ₹12,000</option></select></label></div>
          {message&&!signin&&!stay&&<p className="notice" role="status">{message}</p>}
          {results.isPending&&<p role="status">Finding stays…</p>}
          {results.error&&<p className="notice" role="alert">{results.error.message}</p>}
          {results.data?.items.length===0&&<p className="empty">No stays match. Try another destination, budget, or date range.</p>}
          <div className="cards">{results.data?.items.map(item=><article className="card" key={item.id}>
            <button className="card-photo" onClick={()=>{setStay(item);setMessage('');}} aria-label={'View rooms at '+item.name}>
              <img src={item.image} alt=""/><span className="rating">★ {(item.rating/10).toFixed(1)}</span>
            </button>
            <div className="card-body"><p className="destination">{item.destination}, India</p><h3>{item.name}</h3><p>{item.description}</p>
            <div className="card-bottom"><span><strong>{money(item.nightly)}</strong> <small>/ night</small></span><button className="outline" onClick={()=>{setStay(item);setMessage('');}}>View rooms</button></div></div>
          </article>)}</div>
        </section>
      </div>
    </>}
    {tab!=='explore'&&<section className="shell account-area">
      <h1>{tab==='trips'?'My trips':'Staff portal'}</h1>
      {message&&!signin&&<p className="notice" role="status">{message}</p>}
      {!user&&<button className="primary" onClick={()=>setSignin(true)}>Sign in</button>}
      {user&&tab==='portal'&&user.role==='traveler'&&<p className="notice">Sign in with a staff account to manage reservations or inventory.</p>}
      {user&&(tab==='trips'||user.role!=='traveler')&&<>
        <h2>{tab==='trips'?'Your itinerary':'Reservations'}</h2>
        {bookings.isPending&&<p>Loading reservations…</p>}
        {bookings.error&&<p role="alert">{bookings.error.message}</p>}
        {bookings.data?.length===0&&<p className="empty">No reservations yet.</p>}
        {bookings.data?.map(b=><article className="row" key={b.id}><div><h3>{b.property}</h3><p>{b.room} · {b.arrival} to {b.departure}</p><small>{b.id}</small></div>
          <div><strong>{money(b.total)}</strong><p>{b.status==='cancelled'?'Refund recorded '+money(b.refund):'Confirmed'}</p>
          {b.status==='confirmed'&&user.role!=='manager'&&<button className="outline" disabled={working} onClick={()=>void perform(async()=>{await api('/bookings/'+b.id+'/cancel','POST');setMessage('Booking cancelled.');await refresh();})}>Cancel booking</button>}</div></article>)}
        {tab==='portal'&&['manager','admin'].includes(user.role)&&<><h2>Room inventory</h2>
          {inventory.error&&<p role="alert">{inventory.error.message}</p>}
          {inventory.data?.map(r=><article className="row" key={r.id}><div><h3>{r.property}</h3><p>{r.name} · {r.capacity} guests · {money(r.nightly)}</p></div>
            <button className="outline" disabled={working} onClick={()=>void perform(async()=>{await api('/inventory/'+r.id,'PATCH',{active:!r.active});await refresh();})}>{r.active?'Pause availability':'Resume availability'}</button></article>)}
        </>}
      </>}
    </section>}
    </main>
    <footer><div className="shell"><strong>TripSphere</strong><span>{config?.demo?'Local demo · Simulated payments':'Simulated payments'}</span></div></footer>
    {stay&&!selection&&!signin&&<Modal title={stay.name} close={()=>{setStay(null);setMessage('');}}>
      <p>{stay.description}</p><p>{criteria.arrival} to {criteria.departure} · {criteria.guests} guests</p>
      {message&&<p className="notice" role="status">{message}</p>}
      {rooms.isPending&&<p>Checking room availability…</p>}
      {rooms.error&&<p role="alert">{rooms.error.message}</p>}
      {rooms.data?.length===0&&<p>No rooms remain available for these dates.</p>}
      {rooms.data?.map(room=><article className="row" key={room.id}><div><h3>{room.name}</h3><p>{room.plan} · Sleeps {room.capacity}</p><strong>{money(room.nightly)} / night</strong></div>
        <button className="primary" disabled={working} onClick={()=>checkout(room)}>Select room</button></article>)}
    </Modal>}
    {selection&&<Modal title="Complete your reservation" close={()=>{setSelection(null);setMessage('');void refresh();}}>
      <p>{stay?.name} · {selection.room.name}</p>
      <p>Held until {new Date(selection.hold.expires).toLocaleTimeString()} · <strong>{money(selection.hold.total)} total</strong></p>
      {message&&<p className="notice" role="status">{message}</p>}
      <form className="stack" onSubmit={e=>{e.preventDefault();complete('paid');}}>
        {names.map((name,i)=><label key={i}>Guest {i+1}<input required maxLength={100} value={name} onChange={e=>setNames(names.map((v,j)=>j===i?e.target.value:v))}/></label>)}
        <p>Payment simulator. No card details required.</p>
        <button className="primary" disabled={working}>Simulate payment</button>
        <button className="outline" type="submit" disabled={working} onClick={e=>{e.preventDefault();complete('declined');}}>Simulate decline</button>
      </form>
    </Modal>}
    {signin&&<Modal title={user?'Your account':accountMode==='create'?'Create a TripSphere account':'Sign in to TripSphere'} close={()=>{setSignin(false);setMessage('');}}>
      {message&&<p className="notice" role="status">{message}</p>}
      {user&&<p>{user.name} · {user.role}</p>}
      <form className="stack" onSubmit={e=>{e.preventDefault();void perform(async()=>{
        const creating=accountMode==='create';
        await api(creating?'/auth/register':'/auth/login','POST',{user:accountMode==='staff'?account:username,password,...(creating?{name:displayName}:{})});
        setPassword('');setSignin(false);setAccountMode(null);await refresh();
      });}}>
        {accountMode==='staff'?<label>Account<select value={account} onChange={e=>setAccount(e.target.value)}>{accounts.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>:
          <label>Username<input value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username" minLength={3} maxLength={32} required/></label>}
        {accountMode==='create'&&<label>Name<input value={displayName} onChange={e=>setDisplayName(e.target.value)} autoComplete="name" maxLength={80} required/></label>}
        {!(accountMode==='staff'&&config?.demo)&&<label>Password<input type="password" autoComplete={accountMode==='create'?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)} minLength={accountMode==='create'?12:undefined} maxLength={128} required/></label>}
        <button className="primary" disabled={working} type="submit">{accountMode==='create'?'Create account':user?'Switch account':'Sign in'}</button>
        {!user&&<>
          {config?.registrationEnabled&&<button type="button" className="outline" disabled={working} onClick={()=>{setAccountMode(accountMode==='create'?'personal':'create');setPassword('');setMessage('');}}>{accountMode==='create'?'Back to sign in':'Create an account'}</button>}
          {accountMode!=='create'&&<button type="button" className="outline" disabled={working} onClick={()=>{setAccountMode(accountMode==='staff'?'personal':'staff');setPassword('');setMessage('');}}>{accountMode==='staff'?'Personal account sign-in':'Assigned account sign-in'}</button>}
        </>}
        {user&&<button className="outline" type="button" disabled={working} onClick={()=>void perform(async()=>{await api('/auth/logout','POST');setSignin(false);setTab('explore');await refresh();})}>Sign out</button>}
      </form>
    </Modal>}
  </>;
}

function Modal({title,close,children}:{title:string;close:()=>void;children:React.ReactNode}) {
  return <dialog className="modal" ref={element=>{if(element&&!element.open) element.showModal();}} onCancel={event=>{event.preventDefault();close();}} aria-label={title}>
    <div className="modal-head"><h2>{title}</h2><button className="outline" onClick={close}>Close</button></div>{children}
  </dialog>;
}
