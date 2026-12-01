(() => {
"use strict";

const $ = (selector, root=document) => root.querySelector(selector);
const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
const config = window.BREAKFAST_CONFIG || {};
const ownKey = "bc_creator_tokens_v1";
let db = null;
let live = false;
let currentOrigin = "all";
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
    gathering:"Đang tìm người",
    negotiating:"Đang thương lượng",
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
function renderDealCard(deal){
  const isMine=Boolean(readOwners()[deal.id]);
  const origin=deal.origin==="merchant" ? "DEAL TỪ QUÁN" : "Ý TƯỞNG CỘNG ĐỒNG";
  const status=statusLabel(deal.status);
  const count=Number(deal.interest_count||0);
  const target=Math.max(1,Number(deal.target_people||10));
  const progress=Math.min(100,Math.round(count/target*100));
  const isClosed=deal.status==="closed" || deal.status==="paused" || deal.status==="connected";
  const subtitle=deal.origin==="merchant"
    ? (deal.merchant_name ? "Quán / nhà cung cấp: "+esc(deal.merchant_name) : "Nhà cung cấp tự đăng")
    : "Người khởi xướng đang phát triển deal";
  const dealMeta=deal.origin==="merchant"
    ? '<div class="deal-economics"><span><small>GIÁ / ƯU ĐÃI</small><b>'+moneyOrText(deal.offer_price)+'</b></span><span><small>SỐ LƯỢNG</small><b>'+(deal.available_quantity ? Number(deal.available_quantity).toLocaleString("vi-VN") : "Chưa nêu")+'</b></span></div>'
    : '<div class="deal-economics"><span><small>MỨC GIÁ MONG MUỐN</small><b>'+moneyOrText(deal.target_price)+'</b></span><span><small>MỤC TIÊU NHÓM</small><b>'+target.toLocaleString("vi-VN")+' người</b></span></div>';
  const channelHint=deal.joined_by_me && deal.discussion_url
    ? '<a class="discussion-link" href="'+esc(deal.discussion_url)+'" target="_blank" rel="noopener noreferrer">Vào kênh trao đổi ↗</a>'
    : deal.has_discussion_channel
      ? '<span class="channel-locked">Tham gia để mở kênh trao đổi</span>'
      : '<span class="channel-locked">Chưa có link trao đổi</span>';
  const joinButton=isMine
    ? '<button class="deal-action deal-action-mine" type="button" disabled>Deal của mày ✓</button>'
    : deal.joined_by_me
      ? '<button class="deal-action deal-action-joined" type="button" disabled>Đã quan tâm ✓</button>'
      : isClosed
        ? '<button class="deal-action deal-action-disabled" type="button" disabled>Chưa nhận thêm</button>'
        : '<button class="deal-action" type="button" data-join-deal="'+esc(deal.id)+'">Tôi quan tâm <span>→</span></button>';
  return '<article class="deal-card '+(deal.origin==="merchant"?"merchant-card":"community-card")+'" id="deal-'+esc(deal.id)+'">'
    +'<div class="deal-card-head"><span class="origin-badge '+(deal.origin==="merchant"?"merchant-badge":"community-badge")+'">'+origin+'</span><span class="status-badge status-'+esc(deal.status)+'"><i></i>'+esc(status)+'</span></div>'
    +'<div class="deal-category">'+esc(deal.category)+' <span>·</span> '+esc(deal.area_label)+'</div>'
    +'<h3>'+esc(deal.title)+'</h3>'
    +'<p class="deal-description">'+esc(deal.description || (deal.origin==="merchant" ? "Nhà cung cấp đưa ra một cơ hội bán hàng cho cộng đồng." : "Có cùng nhu cầu? Tham gia để giúp người khởi xướng phát triển deal."))+'</p>'
    +dealMeta
    +'<div class="deal-owner-line"><span class="owner-avatar">'+(deal.origin==="merchant"?"Q":"Ý")+'</span><span>'+subtitle+'</span></div>'
    +'<div class="deal-channel-row">'+channelHint+'</div>'
    +'<div class="deal-progress"><div class="progress-caption"><span>'+count.toLocaleString("vi-VN")+' lượt quan tâm</span><b>'+progress+'%</b></div><div class="progress-track"><span style="width:'+progress+'%"></span></div><small>'+Math.max(target-count,0).toLocaleString("vi-VN")+' người nữa để đạt mục tiêu tham khảo</small></div>'
    +'<div class="deal-card-foot"><span class="deal-date">Đăng '+dateLabel(deal.created_at)+'</span><div class="deal-card-actions">'+(deal.origin==="merchant"&&!isClosed?'<button class="deal-share" type="button" data-share-deal="'+esc(deal.id)+'" data-share-title="'+esc(deal.title)+'">Chia sẻ để kéo khách ↗</button>':'')+joinButton+'</div></div>'
    +(deal.origin==="merchant" ? '<p class="merchant-disclaimer">Thông tin do người đăng cung cấp · Tự xác minh với quán trước khi giao dịch</p>' : '')
    +'</article>';
}
function renderBoard(data){
  board=Array.isArray(data?.deals)?data.deals:[];
  renderStats(data?.total ?? board.length,data?.active ?? board.filter(d=>["gathering","negotiating"].includes(d.status)).length);
  $("#resultsCount").textContent=(data?.total ?? board.length)+" deal phù hợp";
  $("#dealGrid").innerHTML=board.map(renderDealCard).join("");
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
  const items=owned.filter(item=>ownerMap[item.id]);
  if(!items.length){
    host.innerHTML='<div class="my-deals-empty"><span>✳</span><b>Chưa có deal nào do mày khởi xướng trên thiết bị này.</b><small>Tạo một deal mới; mã quản lý sẽ được lưu riêng trên trình duyệt.</small><button class="text-action" type="button" data-open-create>Khởi xướng deal đầu tiên ↗</button></div>';
    return;
  }
  host.innerHTML=items.map(item=>{
    const token=ownerMap[item.id];
    const options=["gathering","negotiating","connected","paused","closed"].map(status=>'<option value="'+status+'" '+(item.status===status?"selected":"")+'>'+statusLabel(status)+'</option>').join("");
    return '<article class="my-deal-card"><div class="my-deal-top"><span class="origin-badge '+(item.origin==="merchant"?"merchant-badge":"community-badge")+'">'+(item.origin==="merchant"?"DEAL TỪ QUÁN":"Ý TƯỞNG CỘNG ĐỒNG")+'</span><span class="my-deal-interest">'+Number(item.interest_count||0)+' lượt quan tâm</span></div><h3>'+esc(item.title)+'</h3><p>'+esc(item.area_label)+' · '+esc(item.category)+'</p><div class="owner-controls"><label>Trạng thái deal<select data-owner-status="'+esc(item.id)+'">'+options+'</select></label><button class="button button-dark button-small" type="button" data-save-status="'+esc(item.id)+'" data-owner-token="'+esc(token)+'">Cập nhật</button></div><div class="owner-channel"><label>Kênh trao đổi / link nhóm<input type="url" data-deal-channel="'+esc(item.id)+'" maxlength="500" value="'+esc(item.discussion_url||"")+'" placeholder="https://zalo.me/…"></label><button type="button" class="text-action" data-save-channel="'+esc(item.id)+'" data-owner-token="'+esc(token)+'">Lưu link trao đổi ↗</button></div></article>';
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
function setOrigin(origin){
  currentOrigin=origin;
  $$(".origin-tab").forEach(button=>{
    const active=button.dataset.origin===origin;
    button.classList.toggle("active",active);
    button.setAttribute("aria-selected",active?"true":"false");
  });
  refreshBoard().catch(showLoadError);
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
function setCreateType(origin){
  const merchant=origin==="merchant";
  $("#createOrigin").value=origin;
  $$(".deal-type-option").forEach(button=>button.classList.toggle("active",button.dataset.createType===origin));
  $("#communityFields").hidden=merchant;
  $("#merchantFields").hidden=!merchant;
  $("#merchantName").required=merchant;
  $("#offerPrice").required=merchant;
  $("#createTitle").textContent=merchant ? "Chủ quán: đăng deal bán thêm" : "Đăng ý tưởng mua chung";
  $("#createIntro").textContent=merchant
    ? "Nhập món/hàng, giá ưu đãi, số lượng và khu vực."
    : "Đưa nhu cầu lên để tìm người cùng mua và cùng phát triển deal.";
  $("#submitDeal").innerHTML=merchant ? 'Đăng deal từ quán <span>→</span>' : 'Đăng ý tưởng <span>→</span>';
  $("#dealDescription").placeholder=merchant
    ? "Món/hàng nào cần bán? Ghi điều kiện ưu đãi nếu có."
    : "Bạn muốn mua món/sản phẩm gì? Điều kiện mong muốn?";
}
function openCreate(origin="community"){
  lastFocused=document.activeElement;
  setCreateType(origin);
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
  $("#merchantTarget").value=10;
  setCreateType("community");
}
async function createDeal(event){
  event.preventDefault();
  if(!live){$("#createMessage").textContent="Chưa kết nối dữ liệu nền tảng.";return;}
  const origin=$("#createOrigin").value;
  const creator=uuid();
  const target=Number(origin==="merchant"?$("#merchantTarget").value:$("#targetPeople").value)||10;
  const quantity=$("#availableQuantity").value.trim();
  const args={
    p_creator_token:creator,
    p_origin:origin,
    p_title:$("#dealTitle").value.trim(),
    p_category:$("#dealCategory").value,
    p_area_label:$("#dealArea").value.trim(),
    p_description:$("#dealDescription").value.trim(),
    p_target_people:target,
    p_target_price:origin==="community"?$("#targetPrice").value.trim():"",
    p_merchant_name:origin==="merchant"?$("#merchantName").value.trim():"",
    p_offer_price:origin==="merchant"?$("#offerPrice").value.trim():"",
    p_available_quantity:origin==="merchant"&&quantity?Number(quantity):null,
    p_expires_on:origin==="merchant"&&$("#expiresOn").value?$("#expiresOn").value:null,
    p_discussion_url:$("#dealDiscussionUrl").value.trim()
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
    showToast("Đã tạo deal. Mày là người khởi xướng và đang giữ quyền quản lý.");
    document.querySelector("#myDeals").scrollIntoView({behavior:"smooth",block:"start"});
  }catch(error){
    $("#createMessage").textContent=error?.message || "Chưa tạo được deal.";
    $("#createMessage").classList.add("error");
  }finally{
    button.disabled=false;
    button.innerHTML='Đăng deal <span>→</span>';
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
async function shareDeal(id,title,button){
  const url=new URL(window.location.href);
  url.searchParams.delete("refresh");
  url.searchParams.set("deal",id);
  url.hash="";
  const shareUrl=url.toString();
  const label=button.textContent;
  button.disabled=true;
  try{
    if(navigator.share){
      await navigator.share({title:"Breakfast Club · "+(title||"Deal"),text:"Deal này đang cần người quan tâm. Xem tại:",url:shareUrl});
      showToast("Đã mở chia sẻ deal.");
    }else{
      let copied=false;
      if(navigator.clipboard?.writeText){
        await navigator.clipboard.writeText(shareUrl);
        copied=true;
      }else{
        const field=document.createElement("textarea");
        field.value=shareUrl;
        field.style.position="fixed";
        field.style.opacity="0";
        document.body.appendChild(field);
        field.select();
        copied=document.execCommand("copy");
        field.remove();
      }
      if(!copied) throw new Error("Không sao chép được link. Hãy thử lại trên trình duyệt HTTPS.");
      showToast("Đã sao chép link. Gửi cho cộng đồng để kéo khách.");
    }
  }catch(error){
    if(error?.name!=="AbortError")showToast(error?.message||"Chưa chia sẻ được link.",true);
  }finally{
    button.disabled=false;
    button.textContent=label;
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
$$("[data-open-create]").forEach(button=>button.addEventListener("click",()=>openCreate(button.dataset.createOrigin||"community")));
$$("[data-show-origin]").forEach(button=>button.addEventListener("click",event=>{
  event.preventDefault();
  setOrigin(button.dataset.showOrigin||"merchant");
  $("#explore").scrollIntoView({behavior:"smooth",block:"start"});
}));
$("#closeCreate").addEventListener("click",closeCreate);
$("#cancelCreate").addEventListener("click",closeCreate);
$("#createModal").addEventListener("click",event=>{if(event.target===$("#createModal"))closeCreate()});
$$("[data-create-type]").forEach(button=>button.addEventListener("click",()=>setCreateType(button.dataset.createType)));
$("#createDealForm").addEventListener("submit",createDeal);

$(".origin-tabs").addEventListener("click",event=>{
  const button=event.target.closest("[data-origin]");
  if(button)setOrigin(button.dataset.origin);
});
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
  const shareButton=event.target.closest("[data-share-deal]");
  if(shareButton){
    shareDeal(shareButton.dataset.shareDeal,shareButton.dataset.shareTitle||"",shareButton);
    return;
  }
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
setCreateType("community");
visitorToken();
refreshBoard().catch(showLoadError);
window.setInterval(()=>{
  if(document.visibilityState==="visible")refreshBoard().catch(showLoadError);
},45000);
document.addEventListener("visibilitychange",()=>{
  if(document.visibilityState==="visible")refreshBoard().catch(showLoadError);
});
})();