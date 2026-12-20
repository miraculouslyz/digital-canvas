// View-only compatibility for older KDB snapshots that predate wire_signals.
// IDs describe exact NPI conductor sets, never instance, pin or net label text.
export function kdbWireSignals(view) {
  if (Array.isArray(view.wire_signals) && view.wire_signals.length === view.edges.length)
    return view.wire_signals;
  const ends=new Map();
  const key=(end)=>JSON.stringify(end);
  for (const c of view.cells) for (const pin of c.pins ?? [])
    ends.set(key(["c",c.name,pin.name]),pin);
  for (const p of view.ports)
    ends.set(key(["p",p.name,p.name]),p);
  const exact=p=>Array.isArray(p?.bits)&&p.bits.length>0&&p.bits.every(Number.isSafeInteger);
  return view.edges.map(([a,b,w],i)=>{
    const old=view.wire_signals?.[i];
    if (old) return old; // Explicit unresolved metadata is authoritative.
    const pa=ends.get(key(a)),pb=ends.get(key(b));
    const ports=[a,b].filter(e=>e[0]==="p").map(e=>e[1]);
    const empty={id:null,name:"",ports};
    if (!pa || !pb || !Number.isSafeInteger(w) || w<=0) return empty;
    let shared;
    if(exact(pa)&&exact(pb)) {
      const targets=new Set(pb.bits);
      shared=new Set(pa.bits.filter(bit=>targets.has(bit)));
    } else {
      // Earlier scope payloads omit boundary bits. A complete, non-repeating
      // pin bus of exactly the edge width fixes the intersection unambiguously.
      const pin=a[0]==="p"&&b[0]==="c"?pb:b[0]==="p"&&a[0]==="c"?pa:null;
      if(!exact(pin)||pin.bits.length!==w) return empty;
      shared=new Set(pin.bits);
    }
    if(shared.size!==w) return empty;
    const name=pa.native_net || pb.native_net || ports[0] || "";
    return {id:[...shared].sort((x,y)=>x-y).join("."),name,ports,whole:false};
  });
}
