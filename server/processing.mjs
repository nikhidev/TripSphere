import { Problem } from './db.mjs';

export function localQuote({nightly,arrival,nights,guests}) {
  let subtotal=0;
  for(let day=0;day<nights;day++) {
    const month=new Date(Date.parse(arrival)+day*86400000).getUTCMonth()+1;
    subtotal+=Math.round(nightly*([11,12,1,2].includes(month)?1.2:1)) + Math.max(0,guests-2)*70000;
  }
  if(nights>=7) subtotal=Math.round(subtotal*0.9);
  return Math.round(subtotal*1.12);
}

export function processing(url,key) {
  async function call(path,body) {
    for(let attempt=0;attempt<2;attempt++) {
      try {
        const response=await fetch(new URL(path,url),{
          method:'POST',headers:{'Content-Type':'application/json','X-Service-Key':key},body:JSON.stringify(body),
          signal:AbortSignal.timeout(1500),
        });
        if(response.ok) return await response.json();
        if(response.status<500) break;
      } catch { /* retry once within the service timeout budget */ }
    }
    throw new Problem(503,'The travel processing service is unavailable. Try again shortly.');
  }
  return {
    quote: url ? async data=>(await call('/quote',data)).total : async data=>localQuote(data),
    rank: url ? async items=>(await call('/rank',{items})).items : async items=>items.sort((a,b)=>b.rating-a.rating||a.nightly-b.nightly||a.id.localeCompare(b.id)),
  };
}
