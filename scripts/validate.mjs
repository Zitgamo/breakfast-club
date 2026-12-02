import { readFileSync } from "node:fs";
import vm from "node:vm";
const html=readFileSync("index.html","utf8");
const app=readFileSync("app.js","utf8");
const config=readFileSync("config.js","utf8");
const css=readFileSync("styles.css","utf8");
const dealQualityMigration=readFileSync("supabase/migrations/20261202025503_personal_food_invites.sql","utf8");
const context={window:{}};
vm.runInNewContext(config,context,{timeout:1000});
const c=context.window.BREAKFAST_CONFIG;
if(!c?.supabaseUrl || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(c.supabaseUrl)) throw Error("Invalid Supabase project URL");
if(!c.supabaseAnonKey || /service_role|secret/i.test(c.supabaseAnonKey)) throw Error("Missing/unsafe public key");
for(const id of ["previewBanner","homeView","inviteView","inviteContent","inviteError","myDealsGrid","myCount","createModal","createDealForm","dealTitle","dealShopName","dealArea","dealDescription","targetPeople","createMessage"]) {
  if(!html.includes('id="'+id+'"')) throw Error("Missing HTML element: "+id);
}
for(const asset of ["styles.css?v=20261202-12","config.js?v=20261202-11","app.js?v=20261202-11"]) {
  if(!html.includes(asset)) throw Error("Missing/versionless asset reference: "+asset);
}
for(const rpc of ["get_deal_board","get_my_deals","create_deal","join_deal","update_deal_status"]) {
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
for(const rule of ["Nhập tên quán để bạn bè biết điểm hẹn.","v_category <> 'Món ngon'"]) {
  if(!dealQualityMigration.includes(rule)) throw Error("Missing server-side deal quality rule: "+rule);
}
if(!html.includes('class="hero-gallery"') || !css.includes(".hero-gallery")) throw Error("Food photo hero gallery is missing.");
for(const photo of ["https://images.pexels.com/photos/34683313/pexels-photo-34683313/free-photo-of-delicious-bowl-of-vietnamese-pho-on-rustic-table.jpeg?auto=compress&cs=tinysrgb&dpr=1&h=750&w=1260","https://images.pexels.com/photos/36433563/pexels-photo-36433563/free-photo-of-vietnamese-iced-coffee-and-flag-glass-on-rustic-table.jpeg?auto=compress&cs=tinysrgb&dpr=1&h=750&w=1260"]) {
  if(!html.includes(photo)) throw Error("Missing restored hero photo: "+photo);
}
if(!css.includes(".hero-photo-main") || !css.includes(".hero-photo-side")) throw Error("Responsive hero photo layout is missing.");
if(!css.includes("height:460px") || !css.includes("height:355px") || !css.includes("width:min(1160px")) throw Error("Large desktop food-photo hero sizing is missing.");
if(!css.length) throw Error("styles.css is empty");
if(/service_role|secret/i.test(String(c.supabaseAnonKey))) throw Error("Secret/service-role key detected in public config.");
console.log("Static validation passed: personal dining invites, share route, Supabase RPCs, responsive CSS and public-key safety.");
