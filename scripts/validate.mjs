import { readFileSync } from "node:fs";
import vm from "node:vm";
const html=readFileSync("index.html","utf8");
const app=readFileSync("app.js","utf8");
const config=readFileSync("config.js","utf8");
const css=readFileSync("styles.css","utf8");
const context={window:{}};
vm.runInNewContext(config,context,{timeout:1000});
const c=context.window.BREAKFAST_CONFIG;
if(!c?.supabaseUrl || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(c.supabaseUrl)) throw Error("Invalid Supabase project URL");
if(!c.supabaseAnonKey || /service_role|secret/i.test(c.supabaseAnonKey)) throw Error("Missing/unsafe public key");
for(const id of ["previewBanner","dealSearch","dealGrid","emptyState","myDealsGrid","createModal","createDealForm","createOrigin","dealDiscussionUrl","merchantPath","promoterPath","createIntro"]) {
  if(!html.includes('id="'+id+'"')) throw Error("Missing HTML element: "+id);
}
for(const asset of ["styles.css?v=20261201-5","config.js?v=20261201-5","app.js?v=20261201-5"]) {
  if(!html.includes(asset)) throw Error("Missing/versionless asset reference: "+asset);
}
for(const rpc of ["get_deal_board","get_my_deals","create_deal","join_deal","update_deal_status","set_deal_discussion_url"]) {
  if(!app.includes(rpc)) throw Error("Expected marketplace RPC missing: "+rpc);
}
const productCopy=html+"\n"+app;
for(const copy of ["Ý tưởng cộng đồng","Deal từ quán","Không ôm hàng","Không thu tiền","Chủ quán: đăng deal bán thêm","Chọn deal để rủ khách","Chia sẻ để kéo khách"]) {
  if(!productCopy.includes(copy)) throw Error("Missing marketplace proposition text: "+copy);
}
if(!css.includes(".deal-grid") || !css.includes("@media(max-width:700px)")) throw Error("Marketplace responsive layout missing");
if(/(^|\s)\$\("\[data-open-create\]"\)\.forEach/.test(app) || /(^|\s)\$\("\[data-show-origin\]"\)\.forEach/.test(app)) throw Error("Multi-element event handlers must use querySelectorAll helper $");
if(!css.length) throw Error("styles.css is empty");
if(/service_role|secret/i.test(String(c.supabaseAnonKey))) throw Error("Secret/service-role key detected in public config.");
console.log("Static validation passed: marketplace HTML, JS, config, RPCs, responsive CSS and public-key safety.");
