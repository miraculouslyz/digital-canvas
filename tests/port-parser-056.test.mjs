// Run with node --test tests/port-parser-056.test.mjs (independent of package.json's module type).
import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const src=await readFile(new URL("../ui/port-parser.js",import.meta.url),"utf8");
const {parsePortSnippet:parse}=await import("data:text/javascript;base64,"+Buffer.from(src).toString("base64"));
const row=(name,direction="input",width=1,range="",kind="wire")=>({name,direction,width,range,kind});
const ok=(input,expected)=>assert.deepEqual(parse(input),{rows:expected,errors:[]});
const reject=(s,o)=>{const r=parse(s,o);assert.deepEqual(r.rows,[]);assert.ok(r.errors[0]);};
test("CSV matches the documented example; mixed rows never lose width",()=>{
  ok("data_i, input, 8\ndata_o, output, 32",[row("data_i","input",8,"[7:0]"),row("data_o","output",32,"[31:0]")]);
  ok("clk,input\ndata,output,4",[row("clk"),row("data","output",4,"[3:0]")]);
  ok("input,foo,8\noutput,bar,32",[row("foo","input",8,"[7:0]"),row("bar","output",32,"[31:0]")]);
  ok("i,input,8,wire\no,output,4,reg",[row("i","input",8,"[7:0]"),row("o","output",4,"[3:0]","reg")]);});
test("Named columns and literal indexing, including negative/single-bit ranges",()=>{
  ok("name\tdirection\trange\twidth\nio\tinout\t[0:7]\t8\nfoo\toutput\t[-1:-1]\t1",[row("io","inout",8,"[0:7]"),row("foo","output",1,"[-1:-1]")]);
  ok("module t(input wire [0:7] a,b, output reg [15:8] c, inout io); endmodule",[
    row("a","input",8,"[0:7]"), row("b","input",8,"[0:7]"),row("c","output",8,"[15:8]","reg"),row("io","inout")]);
  ok("input\twire [7:3] a;\noutput\tlogic b;",[row("a","input",5,"[7:3]"),row("b","output",1,"","reg")]);});
test("Unsupported declarations never silently become scalar or phantom pins",()=>{
 for(const bad of ["input [4096:0] a;","input [WIDTH-1:0] a,b;","input signed [7:0] x;","input [0:7] a[3:0];","input a; assign sneaky = a;","input [1:0][1:0] d;","input int a;","module t(a,b);input a;output b;endmodule","input a; output a;","foo,input,5000","foo,input,0","data,input,8,unexpected","name,dir,width,range\nd,input,8,[3:0]","clk,input,1\nclk,output,1","input reg a;"])reject(bad);
 reject("input a,b;",{maxRows:1});});
