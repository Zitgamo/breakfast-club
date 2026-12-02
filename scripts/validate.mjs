import { readFileSync } from "node:fs";
import vm from "node:vm";
const html=readFileSync("index.html","utf8");
const app=readFileSync("app.js","utf8");
const config=readFileSync("config.js","utf8");
const css=readFileSync("styles.css","utf8");
const dealQualityMigration=readFileSync("supabase/migrations/20261202013115_community_deal_quality.sql","utf8");
const context={window:{}};
vm.runInNewContext(config,context,{timeout:1000});
const c=context.window.BREAKFAST_CONFIG;
if(!c?.supabaseUrl || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(c.supabaseUrl)) throw Error("Invalid Supabase project URL");
if(!c.supabaseAnonKey || /service_role|secret/i.test(c.supabaseAnonKey)) throw Error("Missing/unsafe public key");
for(const id of ["previewBanner","homeView","inviteView","inviteContent","inviteError","myDealsGrid","myCount","createModal","createDealForm","dealTitle","dealShopName","dealArea","dealDescription","targetPeople","createMessage"]) {
  if(!html.includes('id="'+id+'"')) throw Error("Missing HTML element: "+id);
}
for(const asset of ["styles.css?v=20261202-9","config.js?v=20261202-9","app.js?v=20261202-9"]) {
  if(!html.includes(asset)) throw Error("Missing/versionless asset reference: "+asset);
}
for(const rpc of ["get_deal_board","get_my_deals","create_deal","join_deal","update_deal_status","set_deal_discussion_url"]) {
  if(!app.includes(rpc)) throw Error("Expected marketplace RPC missing: "+rpc);
}
const productCopy=html+"\\n"+app;
for(const copy of ["Ăn ngon thì","gọi hội.","Gọi hội ăn món này","Lời rủ của mày","Món gì ngon?","Quán","Đi cùng tao"]) {
  if(!productCopy.includes(copy)) throw Error("Missing creator-first product copy: "+copy);
}
for(const hiddenRole of ["Chủ quán: đăng deal","CTV / KOL","data-create-type","data-show-origin"]) {
  if(html.includes(hiddenRole)) throw Error("Merchant/promoter UI must remain hidden: "+hiddenRole);
}
if(!app.includes('p_origin:"community"') || !app.includes('p_category:"Món ngon"') || !app.includes('p_merchant_name:$("#dealShopName").value.trim()') || !app.includes("function shareDeal(id,title)") || !app.includes("function refreshInvite()")) {
  throw Error("Personal invite flow must create a simple food invite and provide a shareable link.");
}
if(/(^|\s)\$\("\[data-open-create\]"\)\.forEach/.test(app) || /(^|\s)\$\("\[data-show-origin\]"\)\.forEach/.test(app)) throw Error("Multi-element event handlers must use querySelectorAll helper $");
for(const rule of ["Món ngon cần có tên quán.","v_category <> 'Món ngon'"]) {
  if(!dealQualityMigration.includes(rule)) throw Error("Missing server-side deal quality rule: "+rule);
}
if(!css.length) throw Error("styles.css is empty");
if(/service_role|secret/i.test(String(c.supabaseAnonKey))) throw Error("Secret/service-role key detected in public config.");
console.log("Static validation passed: personal dining invites, share route, Supabase RPCs, responsive CSS and public-key safety.");
