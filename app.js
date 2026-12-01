(() => {
"use strict";

const $ = (selector, root=document) => root.querySelector(selector);
const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
const config = window.BREAKFAST_CONFIG || {};
const ownKey = "bc_creator_tokens_v1";
let db = null;
let live = false;
const currentOrigin = "community";
let currentCategory = "all";
let currentSearch = "";
let searchTimer = null;
let board = [];
let owned = [];
let lastFocused = null;
let sharedDealFocusDone = false;

function uuid(){
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
    const r = Math.random()*16|0;
    return (c==="x" ? r : (r&3|8)).toString(16);
  });
}
function visitorToken(){
  let token = localStorage.getItem("bc_visitor_token");
  if(!token){ token=uuid(); localStorage.setItem("bc_visitor_token",token); }
  return token;
}
function readOwners(){
  try {
    const value = JSON.parse(localStorage.getItem(ownKey) || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
function saveOwner(id, token){
  const map = readOwners();
  map[id] = token;
  const entries = Object.entries(map).slice(-40);
  localStorage.setItem(ownKey, JSON.stringify(Object.fromEntries(entries)));
}
function esc(value){
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"
  }[c]));
}
function moneyOrText(value){ return value ? esc(value) : "Chưa chốt điều kiện"; }
function dateLabel(value){
  if(!value) return "";
  const date = new Date(value + (String(value).length===10 ? "T12:00:00" : ""));
  if(Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("vi-VN",{day:"2-digit",month:"2-digit",year:"numeric"}).format(date);
}
function statusLabel(status){
  return ({
    gathering:"Đang gom người",
    negotiating:"Đang tìm quán / thương lượng",
    connected:"Đã kết nối",
    paused:"Tạm dừng",
    closed:"Đã kết thúc"
  })[status] || "Đang tìm người";
}
function showToast(message, error=false){
  const toast=$("#toast");
  toast.textContent=message;
  toast.classList.toggle("error",error);
  toast.classList.add("visible");
  clearTimeout(showToast.timer);
  showToast.timer=setTimeout(()=>toast.classList.remove("visible"),3200);
}
function setLiveStatus(){
  if(!live) $("#previewBanner").hidden=false;
}
function connect(){
  try {
    const sdk=window.supabase;
    if(config.supabaseUrl && config.supabaseAnonKey && typeof sdk?.createClient==="function"){
      db=sdk.createClient(config.supabaseUrl,config.supabaseAnonKey,{
        auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
        global:{headers:{"x-client-info":"breakfast-club-marketplace"}}
      });
      live=true;
    }
  } catch(error){ console.error("Breakfast Club connection error",error); }
  setLiveStatus();
}
function renderStats(total,active){
  $("#statDeals").textContent=Number(total||0).toLocaleString("vi-VN");
  $("#statActive").textContent=Number(active||0).toLocaleString("vi-VN");
}
function normalizeVisualText(value){
  return String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
}
function dealVisual(deal){
  const words=normalizeVisualText([deal.title,deal.category,deal.description].join(" "));
  if(/\bpho\b/.test(words)) return {theme:"cover-pho",icon:"🍜",label:"MÓN ĂN",image:"https://images.pexels.com/photos/34683313/pexels-photo-34683313/free-photo-of-delicious-bowl-of-vietnamese-pho-on-rustic-table.jpeg?auto=compress&cs=tinysrgb&dpr=1&h=750&w=1260"};
  if(/ca phe|coffee|cafe/.test(words)) return {theme:"cover-coffee",icon:"☕",label:"ĐỒ UỐNG",image:"https://images.pexels.com/photos/36433563/pexels-photo-36433563/free-photo-of-vietnamese-iced-coffee-and-flag-glass-on-rustic-table.jpeg?auto=compress&cs=tinysrgb&dpr=1&h=750&w=1260"};
  if(deal.category==="Đồ uống") return {theme:"cover-coffee",icon:"🥤",label:"ĐỒ UỐNG",image:""};
  return {theme:"cover-food",icon:"🍜",label:"MÓN ĂN",image:""};
}
function renderDealCard(deal){
  const isMine=Boolean(readOwners()[deal.id]);
  const count=Number(deal.interest_count||0);
  const target=Math.max(1,Number(deal.target_people||10));
  const progress=Math.min(100,Math.round(count/target*100));
  const isClosed=["closed","paused","connected"].includes(deal.status);
  const isDrink=deal.category==="Đồ uống";
  const hasShop=Boolean(deal.merchant_name);
  const visual=dealVisual(deal);
  const compactStatus=({
    gathering:"ĐANG GOM",
    negotiating:"ĐANG DEAL QUÁN",
    connected:"ĐÃ KẾT NỐI",
    paused:"TẠM DỪNG",
    closed:"ĐÃ ĐÓNG"
  })[deal.status]||"ĐANG GOM";
  const joinButton=isMine
    ? '<button class="deal-action deal-action-mine" type="button" disabled>Của tao ✓</button>'
    : deal.joined_by_me
      ? '<button class="deal-action deal-action-joined" type="button" disabled>Đã quan tâm ✓</button>'
      : isClosed
        ? '<button class="deal-action deal-action-disabled" type="button" disabled>Đã đóng</button>'
        : '<button class="deal-action" type="button" data-join-deal="'+esc(deal.id)+'">Quan tâm <span>→</span></button>';
  const review=deal.description
    ? '<div class="deal-review"><span class="review-mark">“</span><div><small>GÓC NHÌN NGƯỜI ĐỀ XUẤT · CHƯA XÁC MINH</small><p>'+esc(deal.description)+'</p></div></div>'
    : '';
  const shop=hasShop
    ? '<div class="deal-shop"><small>'+(isDrink?'BRAND':'QUÁN ĐỀ XUẤT')+'</small><b>'+esc(deal.merchant_name)+'</b></div>'
    : '';
  const discussion=deal.joined_by_me && deal.discussion_url
    ? '<a class="discussion-link" href="'+esc(deal.discussion_url)+'" target="_blank" rel="noopener noreferrer">Nhóm trao đổi ↗</a>'
    : '';
  return '<article class="deal-card community-card" id="deal-'+esc(deal.id)+'">'
    +'<div class="deal-cover '+visual.theme+'">'
    +(visual.image?'<img class="deal-cover-image" src="'+esc(visual.image)+'" alt="Ảnh minh họa '+esc(deal.title)+'" loading="lazy">':'<div class="deal-cover-art" aria-hidden="true"><span>'+visual.icon+'</span></div>')
    +'<div class="deal-cover-shade"></div>'
    +'<div class="deal-cover-top"><span class="cover-category">'+visual.icon+' '+visual.label+'</span><span class="cover-status">'+compactStatus+'</span></div>'
    +'<div class="deal-cover-bottom"><div class="cover-count"><b>'+count+'</b><span>/ '+target+' người</span></div><div class="cover-progress"><i style="width:'+progress+'%"></i></div></div>'
    +'</div>'
    +'<div class="deal-card-body">'
    +'<div class="deal-card-location">'+esc(deal.area_label||"")+' <span>·</span> '+esc(deal.category||"")+'</div>'
    +'<h3>'+esc(deal.title)+'</h3>'
    +shop
    +review
    +'<div class="deal-card-bottom"><div class="deal-price"><small>GIÁ MONG MUỐN</small><b>'+moneyOrText(deal.target_price)+'</b></div><div class="deal-card-actions">'+discussion+joinButton+'</div></div>'
    +'</div>'
    +'</article>';
}
function renderBoard(data){
  board=Array.isArray(data?.deals)?data.deals:[];
  renderStats(data?.total ?? board.length,data?.active ?? board.filter(d=>["gathering","negotiating"].includes(d.status)).length);
  $("#resultsCount").textContent=(data?.total ?? board.length)+" DEAL";
  $("#dealGrid").innerHTML=board.map(renderDealCard).join("");
  $$(".deal-cover-image").forEach(image=>image.addEventListener("error",()=>image.remove(),{once:true}));
  const sharedDealId=new URLSearchParams(window.location.search).get("deal");
  if(sharedDealId&&!sharedDealFocusDone){
    const sharedCard=document.getElementById("deal-"+sharedDealId);
    if(sharedCard){
      sharedDealFocusDone=true;
      requestAnimationFrame(()=>sharedCard.scrollIntoView({behavior:"smooth",block:"center"}));
    }
  }
  $("#emptyState").hidden=board.length>0;
  $("#dealGrid").hidden=board.length===0;
  $("#loadError").hidden=true;
  renderMyDeals();
}
function renderMyDeals(){
  const host=$("#myDealsGrid");
  const ownerMap=readOwners();
  const items=owned.filter(item=>ownerMap[item.id] && item.origin==="community");
  if(!items.length){
    host.innerHTML='<div class="my-deals-empty"><span>✳</span><b>Chưa có deal nào do mày khởi xướng.</b><small>Tạo deal đầu tiên, đề xuất quán và chia sẻ trải nghiệm.</small><button class="text-action" type="button" data-open-create>Tạo deal ↗</button></div>';
    return;
  }
  host.innerHTML=items.map(item=>{
    const token=ownerMap[item.id];
    const options=["gathering","negotiating","connected","paused","closed"].map(status=>'<option value="'+status+'" '+(item.status===status?"selected":"")+'>'+statusLabel(status)+'</option>').join("");
    return '<article class="my-deal-card"><div class="my-deal-top"><span class="origin-badge community-badge">DEAL TAO KHỞI XƯỚNG</span><span class="my-deal-interest">'+Number(item.interest_count||0)+' lượt quan tâm</span></div><h3>'+esc(item.title)+'</h3><p>'+esc(item.area_label)+' · '+esc(item.category)+'</p>'+(item.merchant_name?'<p class="my-deal-shop">'+(item.category==="Đồ uống"?"Brand: ":"Quán đề xuất: ")+'<b>'+esc(item.merchant_name)+'</b></p>':'')+(item.description?'<p class="my-deal-review">'+esc(item.description)+'</p>':'')+'<div class="owner-controls"><label>Trạng thái deal<select data-owner-status="'+esc(item.id)+'">'+options+'</select></label><button class="button button-dark button-small" type="button" data-save-status="'+esc(item.id)+'" data-owner-token="'+esc(token)+'">Cập nhật</button></div><div class="owner-channel"><label>Kênh trao đổi / link nhóm<input type="url" data-deal-channel="'+esc(item.id)+'" maxlength="500" value="'+esc(item.discussion_url||"")+'" placeholder="https://zalo.me/…"></label><button type="button" class="text-action" data-save-channel="'+esc(item.id)+'" data-owner-token="'+esc(token)+'">Lưu link trao đổi ↗</button></div></article>';
  }).join("");
}
async function refreshBoard(){
  if(!live){
    $("#loadError").hidden=false;
    $("#loadError").textContent="Chưa kết nối được dữ liệu nền tảng. Kiểm tra kết nối rồi tải lại trang.";
    $("#dealGrid").hidden=true;
    $("#emptyState").hidden=true;
    renderMyDeals();
    return;
  }
  const args={
    p_origin:currentOrigin,
    p_category:currentCategory,
    p_search:currentSearch,
    p_visitor_token:visitorToken()
  };
  const {data,error}=await db.rpc("get_deal_board",args);
  if(error)throw error;
  renderBoard(data);
  await refreshMyDeals();
}
async function refreshMyDeals(){
  if(!live){owned=[];renderMyDeals();return;}
  const tokens=Object.values(readOwners());
  if(!tokens.length){owned=[];renderMyDeals();return;}
  const {data,error}=await db.rpc("get_my_deals",{p_creator_tokens:tokens});
  if(error)throw error;
  owned=Array.isArray(data)?data:[];
  renderMyDeals();
}

function setCategory(category){
  currentCategory=category;
  $$(".category-chip").forEach(button=>button.classList.toggle("active",button.dataset.category===category));
  refreshBoard().catch(showLoadError);
}
function showLoadError(error){
  console.error(error);
  $("#loadError").hidden=false;
  $("#loadError").textContent=error?.message || "Chưa tải được danh sách deal. Thử tải lại trang.";
}
const dealReasonOptions={
  drink:[
    ["Món signature của thương hiệu","Món signature của thương hiệu"],
    ["Công thức hoặc hương vị riêng","Công thức hoặc hương vị riêng"],
    ["Thức uống đáng thử vì giá tốt","Đáng thử vì giá tốt"]
  ],
  food:[
    ["Quán nổi bật trong khu vực","Quán nổi bật trong khu vực"],
    ["Món signature khó tìm","Món signature / khó tìm"],
    ["Công thức hoặc nguyên liệu đặc biệt","Công thức / nguyên liệu đặc biệt"],
    ["Đặc sản địa phương","Đặc sản địa phương"],
    ["Chất lượng xứng đáng với giá","Chất lượng xứng đáng với giá"]
  ]
};
function setDealType(kind){
  const type=kind==="food"?"food":"drink";
  const isDrink=type==="drink";
  $("#dealKind").value=type;
  $$("[data-deal-type]").forEach(button=>{
    const active=button.dataset.dealType===type;
    button.classList.toggle("active",active);
    button.setAttribute("aria-pressed",String(active));
  });
  $("#dealTitleLabel").innerHTML=(isDrink?"Tên thức uống cụ thể":"Tên món ăn cụ thể")+' <i>*</i>';
  $("#dealTitle").placeholder=isDrink?"Ví dụ: Trà ô long kem cheese":"Ví dụ: Phở bò tái đặc biệt";
  $("#dealShopNameLabel").innerHTML=(isDrink?"Thương hiệu":"Quán muốn đề xuất")+' <i>*</i>';
  $("#dealShopName").placeholder=isDrink?"Ví dụ: Katinat, Phê La…":"Tên quán mày thật sự muốn giới thiệu";
  $("#dealReason").innerHTML='<option value="" selected disabled>Chọn lý do nổi bật…</option>'+dealReasonOptions[type].map(([value,label])=>'<option value="'+esc(value)+'">'+esc(label)+'</option>').join("");
  $("#dealDescription").placeholder=isDrink?"Vị gì đặc biệt? Mày thích điểm nào?":"Món này ngon ở đâu? Quán có gì đáng chọn?";
  $("#dealReasonHint").textContent=isDrink
    ?"Nêu trải nghiệm thật về món uống. Đây là góc nhìn của người đề xuất."
    :"Nói rõ vì sao quán đáng chọn: món đặc trưng, công thức riêng hay nổi bật trong khu vực.";
}
function openCreate(){
  lastFocused=document.activeElement;
  $("#createTitle").textContent="Tạo deal mới";
  $("#createIntro").textContent="Chọn đúng món và lý do người khác nên thử.";
  setDealType("drink");
  $("#createMessage").textContent="";
  $("#createModal").hidden=false;
  document.body.classList.add("modal-open");
  setTimeout(()=>$("#dealTitle").focus(),50);
}
function closeCreate(){
  $("#createModal").hidden=true;
  document.body.classList.remove("modal-open");
  if(lastFocused?.focus)lastFocused.focus();
}
function cleanForm(){
  $("#createDealForm").reset();
  $("#createOrigin").value="community";
  $("#targetPeople").value=10;
  setDealType("drink");
}
async function createDeal(event){
  event.preventDefault();
  if(!live){$("#createMessage").textContent="Chưa kết nối dữ liệu nền tảng.";return;}
  const creator=uuid();
  const target=Number($("#targetPeople").value)||10;
  const kind=$("#dealKind").value;
  const reason=$("#dealReason").value;
  const detail=$("#dealDescription").value.trim();
  const creatorReview=(reason+". "+detail).slice(0,600);
  const args={
    p_creator_token:creator,
    p_origin:"community",
    p_title:$("#dealTitle").value.trim(),
    p_category:kind==="drink"?"Đồ uống":"Món ăn",
    p_area_label:$("#dealArea").value.trim(),
    p_description:creatorReview,
    p_target_people:target,
    p_target_price:$("#targetPrice").value.trim(),
    p_merchant_name:$("#dealShopName").value.trim(),
    p_offer_price:"",
    p_available_quantity:null,
    p_expires_on:null,
    p_discussion_url:""
  };
  const button=$("#submitDeal");
  button.disabled=true;button.textContent="Đang đăng deal…";
  $("#createMessage").textContent="";
  try{
    const {data,error}=await db.rpc("create_deal",args);
    if(error)throw error;
    if(!data?.id)throw new Error("Không nhận được mã deal. Vui lòng thử lại.");
    saveOwner(data.id,creator);
    cleanForm();closeCreate();
    await refreshBoard();
    showToast("Đã tạo deal. Mày phụ trách rủ người và kết nối với "+(kind==="drink"?"brand":"quán")+".");
    document.querySelector("#myDeals").scrollIntoView({behavior:"smooth",block:"start"});
  }catch(error){
    $("#createMessage").textContent=error?.message || "Chưa tạo được deal.";
    $("#createMessage").classList.add("error");
  }finally{
    button.disabled=false;
    button.innerHTML='Tạo deal <span>→</span>';
  }
}
async function joinDeal(id,button){
  if(!live){showToast("Chưa kết nối dữ liệu nền tảng.",true);return;}
  button.disabled=true;
  const original=button.innerHTML;
  button.textContent="Đang ghi nhận…";
  try{
    const {data,error}=await db.rpc("join_deal",{p_deal_id:id,p_visitor_token:visitorToken()});
    if(error)throw error;
    await refreshBoard();
    showToast(data?.inserted===false ? "Mày đã quan tâm deal này rồi." : "Đã ghi nhận lượt quan tâm. Đây chưa phải đơn hàng.");
  }catch(error){
    showToast(error?.message || "Chưa tham gia được deal.",true);
    button.disabled=false;
    button.innerHTML=original;
  }
}

async function saveStatus(id,token,button){
  const status=$('[data-owner-status="'+CSS.escape(id)+'"]').value;
  button.disabled=true;button.textContent="Đang lưu…";
  try{
    const {error}=await db.rpc("update_deal_status",{p_deal_id:id,p_creator_token:token,p_status:status});
    if(error)throw error;
    await refreshBoard();
    showToast("Đã cập nhật trạng thái deal.");
  }catch(error){showToast(error?.message || "Không cập nhật được trạng thái.",true);}
  finally{button.disabled=false;button.textContent="Cập nhật";}
}

async function saveDiscussionUrl(id,token,button){
  const input=$('[data-deal-channel="'+CSS.escape(id)+'"]');
  const original=button.textContent;
  button.disabled=true;button.textContent="Đang lưu…";
  try{
    const {error}=await db.rpc("set_deal_discussion_url",{p_deal_id:id,p_creator_token:token,p_discussion_url:input.value.trim()});
    if(error)throw error;
    await refreshBoard();
    showToast("Đã cập nhật kênh trao đổi. Người quan tâm sẽ thấy link sau khi tham gia.");
  }catch(error){showToast(error?.message||"Không lưu được link trao đổi.",true);}
  finally{button.disabled=false;button.textContent=original;}
}
$$("[data-open-create]").forEach(button=>button.addEventListener("click",()=>openCreate()));
$$("[data-deal-type]").forEach(button=>button.addEventListener("click",()=>setDealType(button.dataset.dealType)));
$("#closeCreate").addEventListener("click",closeCreate);
$("#cancelCreate").addEventListener("click",closeCreate);
$("#createModal").addEventListener("click",event=>{if(event.target===$("#createModal"))closeCreate()});
$("#createDealForm").addEventListener("submit",createDeal);


$(".category-row").addEventListener("click",event=>{
  const button=event.target.closest("[data-category]");
  if(button)setCategory(button.dataset.category);
});
$("#dealSearch").addEventListener("input",()=>{
  clearTimeout(searchTimer);
  searchTimer=setTimeout(()=>{
    currentSearch=$("#dealSearch").value.trim();
    refreshBoard().catch(showLoadError);
  },280);
});
$("#dealGrid").addEventListener("click",event=>{
  const button=event.target.closest("[data-join-deal]");
  if(button)joinDeal(button.dataset.joinDeal,button);
});
$("#myDealsGrid").addEventListener("click",event=>{
  const statusButton=event.target.closest("[data-save-status]");
  if(statusButton){saveStatus(statusButton.dataset.saveStatus,statusButton.dataset.ownerToken,statusButton);return;}
  const channelButton=event.target.closest("[data-save-channel]");
  if(channelButton)saveDiscussionUrl(channelButton.dataset.saveChannel,channelButton.dataset.ownerToken,channelButton);
});
document.addEventListener("keydown",event=>{
  if((event.metaKey||event.ctrlKey) && event.key.toLowerCase()==="k"){
    event.preventDefault();$("#dealSearch").focus();
  }
  if(event.key==="Escape" && !$("#createModal").hidden)closeCreate();
});

connect();
visitorToken();
refreshBoard().catch(showLoadError);
window.setInterval(()=>{
  if(document.visibilityState==="visible")refreshBoard().catch(showLoadError);
},45000);
document.addEventListener("visibilitychange",()=>{
  if(document.visibilityState==="visible")refreshBoard().catch(showLoadError);
});
})();