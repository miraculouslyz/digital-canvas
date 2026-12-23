import assert from "node:assert/strict";
import { splitSignalTags } from "../ui/signal-tags.js";
const scope={ports:[{name:"a",width:8},{name:"b",width:1},
  {name:"@marker_1",marker:true,marker_kind:"tag",marker_label:"n[7]",tag_network:"n"},
  {name:"@marker_2",marker:true,marker_kind:"tag",marker_label:"n[3]",tag_network:"n"},
  {name:"@marker_3",marker:true,marker_kind:"tag",marker_label:"a[0]",tag_network:"a"},
  {name:"@marker_4",marker:true,marker_kind:"tag",marker_label:"未命名线网",tag_network:null},
  {name:"@marker_5",marker:true,marker_kind:"tag",marker_label:"TAG · 未绑定",tag_unbound:true},
  {name:"@marker_6",marker:true,marker_kind:"const0",marker_label:"1'b0"}],
  nets:[{name:"a",width:8},{name:"b",width:1},{name:"n",width:8}]};
const full=splitSignalTags(scope);
assert.deepEqual(full.ports.map(p=>p.name),["a","b"]);
assert.deepEqual(full.nets.map(p=>p.name),["n"]);
assert.deepEqual(full.byName.get("n").map(p=>p.name),["@marker_1","@marker_2"]);
assert.deepEqual(full.byName.get("a").map(p=>p.name),["@marker_3"]);
assert.equal(full.marks.length,6);assert.equal(full.loose.length,3);
const search=splitSignalTags(scope,"n[7]");
assert.deepEqual(search.nets.filter(search.signalMatches).map(p=>p.name),["n"]);
assert.equal(search.marks.filter(search.markMatches).length,1);
console.log("PASS port/net counters isolate marks, slice tags grouped under the original net and searchable");
