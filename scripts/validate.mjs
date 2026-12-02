import { readFileSync } from "node:fs";

const html=readFileSync("index.html","utf8");
const app=readFileSync("app.js","utf8");
const css=readFileSync("styles.css","utf8");
const config=readFileSync("config.js","utf8");

for(const id of ["previewBanner","dealGrid","dealCount","emptyState","loadError","createModal","createDealForm","dealTitle","dealShopName","dealTargetPrice","dealOffer","dealArea","dealDescription","targetPeople","createMessage"]) {
  if(!html.includes('id="'+id+'"')) throw Error("Missing HTML element: "+id);
}
for(const asset of ["styles.css?v=20261202-14","app.js?v=20261202-14","config.js?v=20261202-11"]) {
  if(!html.includes(asset)) throw Error("Missing/versionless asset reference: "+asset);
}
for(const rpc of ['"get_deal_board"','"create_deal"','"join_deal"']) {
  if(!app.includes(rpc)) throw Error("Missing Supabase RPC: "+rpc);
}
for(const required of ["data-join-deal","registerHeroClick","joined_by_me","interest_count","target_price","offer_price","p_target_people:targetDefault","p_target_price:","p_offer_price:"]) {
  if(!app.includes(required)) throw Error("Missing click-to-demand behavior: "+required);
}
for(const copy of ["Thấy ngon thì bấm.","Đủ 10 lượt, đi deal.","Mỗi trình duyệt một lượt quan tâm.","BẤM ĐỂ QUAN TÂM","GIÁ NIÊM YẾT","ĐỀ XUẤT KHI ĐỦ 10 LƯỢT","Tặng 1 hột gà cho mỗi tô"]) {
  if(!(html+app).includes(copy)) throw Error("Missing product copy: "+copy);
}
for(const obsolete of ["Gọi hội","Gọi hội ăn món này","Đi cùng tao","Gửi lời rủ","inviteView","shareDeal"]) {
  if((html+app).includes(obsolete)) throw Error("Old personal-invite flow remains: "+obsolete);
}
const photos=[
 "https://images.pexels.com/photos/34683313/pexels-photo-34683313/free-photo-of-delicious-bowl-of-vietnamese-pho-on-rustic-table.jpeg?auto=compress&cs=tinysrgb&dpr=1&h=750&w=1260",
 "https://images.pexels.com/photos/36433563/pexels-photo-36433563/free-photo-of-vietnamese-iced-coffee-and-flag-glass-on-rustic-table.jpeg?auto=compress&cs=tinysrgb&dpr=1&h=750&w=1260"
];
for(const photo of photos) {
  if(!app.includes(photo) || !html.includes(photo)) throw Error("Missing known food photo in homepage or app: "+photo);
}
if(!html.includes('id="heroGallery"') || !html.includes('data-hero-food="pho"') || !html.includes('data-hero-food="coffee"')) {
  throw Error("Large clickable pho and coffee hero photos are missing.");
}
for(const selector of [".deal-cover",".deal-cover-image",".deal-progress",".deal-price",".deal-offer"]) {
  if(!css.includes(selector)) throw Error("Missing image-click board style: "+selector);
}
if(!app.includes('p_category:"Món ngon"') || !app.includes('p_origin:"community"')) throw Error("Community menu listing RPC parameters missing.");
if(!config.includes("supabaseUrl") || !config.includes("supabaseAnonKey")) throw Error("Supabase public config missing.");
const publicKey=config.match(/supabaseAnonKey:\s*"([^"]+)"/)?.[1];
if(!publicKey || /service_role|secret/i.test(publicKey)) throw Error("Do not expose a Supabase secret or service-role key.");
console.log("Static validation passed: photo-click interest, one-per-visitor tracking, 10-person target, list-price display, and no group-invite flow.");
