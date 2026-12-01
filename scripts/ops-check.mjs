import { readFileSync, writeFileSync } from "node:fs";
const base=(process.env.SITE_URL||"https://zitgamo.github.io/breakfast-club/").replace(/\/$/,"");
const cfg=readFileSync("config.js","utf8");
const url=cfg.match(/supabaseUrl:\s*"([^"]+)"/)?.[1];
const key=cfg.match(/supabaseAnonKey:\s*"([^"]+)"/)?.[1];
if(!url||!key) throw Error("Supabase public configuration missing");
async function get(path){
 const r=await fetch(base+path,{signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error(path+" returned HTTP "+r.status);
 return r;
}
async function rpc(name,args={}){
 const r=await fetch(url+"/rest/v1/rpc/"+name,{
  method:"POST",
  headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},
  body:JSON.stringify(args),
  signal:AbortSignal.timeout(15000)
 });
 const body=await r.text();
 if(!r.ok)throw Error(name+" RPC HTTP "+r.status+": "+body.slice(0,250));
 try{return JSON.parse(body)}catch{return body}
}
const result={checkedAt:new Date().toISOString(),site:base,ok:false};
try{
 const page=await get("/");
 const html=await page.text();
 if(!html.includes("Breakfast Club") || !html.includes("Deal nào đang cần bạn?")) throw Error("Marketplace homepage markers missing");
 const configResponse=await get("/config.js");
 const appResponse=await get("/app.js");
 const cssResponse=await get("/styles.css");
 const app=await appResponse.text();
 const css=await cssResponse.text();
 if(!app.includes("get_deal_board") || !css.includes(".deal-grid")) throw Error("Marketplace application assets are stale");
 if(process.argv.includes("--static-only")){
  result.ok=true;console.log(JSON.stringify(result));process.exit(0);
 }
 const board=await rpc("get_deal_board",{
  p_origin:"all",p_category:"all",p_search:"",p_visitor_token:null
 });
 if(!board || !Array.isArray(board.deals) || typeof board.total!=="number") throw Error("Deal board RPC response shape is invalid");
 result.marketplace={total:board.total,active:board.active,returned:board.deals.length};
 result.ok=true;
 console.log(JSON.stringify(result));
}catch(e){
 result.error=e.message;
 writeFileSync("ops-check-result.json",JSON.stringify(result,null,2));
 console.error(JSON.stringify(result));
 process.exit(1);
}
writeFileSync("ops-check-result.json",JSON.stringify(result,null,2));
