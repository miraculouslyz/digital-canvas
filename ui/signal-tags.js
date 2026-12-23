// TAGs are drawings. A TAG belongs under its source network (not its selected bit slice).
export function splitSignalTags(scope, query="") {
  const ports=scope.ports.filter(p=>!p.marker);
  const portNames=new Set(ports.map(p=>p.name));
  const nets=scope.nets.filter(n=>!portNames.has(n.name));
  const names=new Set([...ports,...nets].map(row=>row.name));
  const marks=scope.ports.filter(p=>p.marker);
  const byName=new Map(), loose=[];
  for (const p of marks) {
    const source=p.marker_kind==="tag" && !p.tag_unbound && p.tag_network;
    if (source && names.has(source)) {
      if (!byName.has(source)) byName.set(source,[]);
      byName.get(source).push(p);
    } else loose.push(p);
  }
  const markMatches=p=>!query||[p.marker_label,p.tag_network,p.tag_unbound?"未绑定":"",p.marker_kind==="tag"?"TAG":"常量"]
    .some(s=>s?.toLowerCase().includes(query));
  const signalMatches=n=>!query||n.name.toLowerCase().includes(query)||byName.get(n.name)?.some(markMatches);
  return {ports,nets,marks,byName,loose,markMatches,signalMatches};
}
