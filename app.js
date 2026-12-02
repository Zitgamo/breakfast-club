(() => {
"use strict";

const $ = (selector, root=document) => root.querySelector(selector);
const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
const config = window.BREAKFAST_CONFIG || {};
const ownerKey = "bc_creator_tokens_v1";
let db = null;
let live = false;
let owned = [];
let lastFocused = null;
const inviteId = new URLSearchParams(window.location.search).get("deal");

function uuid(){
  if(window.crypto?.randomUUID) return window.crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{
    const r=Math.random()*16|0; return c==="x"?r:(r&3|8).toString(16);
  });
}
function visitorToken(){
  let token=localStorage.getItem("bc_visitor_token");
  if(!token){token=uuid();localStorage.setItem("bc_visitor_token",token);}
  return token;
}
function ownerMap(){
  try{
    const value=JSON.parse(localStorage.getItem(ownerKey)||"{}");
    return value&&typeof value==="object"&&!Array.isArray(value)?value:{};
  }catch{return {};}
}
function saveOwner(id,token){
  const map=ownerMap();map[id]=token;
  localStorage.setItem(ownerKey,JSON.stringify(Object.fromEntries(Object.entries(map).slice(-60))));
}
function esc(value){
  return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]));
}
function toast(message,error=false){
  const el=$("#toast");el.textContent=message;
  el.classList.toggle("error",error);el.classList.add("visible");
  clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove("visible"),3000);
}
function connect(){
  try{
    if(config.supabaseUrl&&config.supabaseAnonKey&&typeof window.supabase?.createClient==="function"){
      db=window.supabase.createClient(config.supabaseUrl,config.supabaseAnonKey,{
        auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
        global:{headers:{"x-client-info":"breakfast-club-personal-invites"}}
      });
      live=true;
    }
  }catch(error){console.error("Supabase connection error",error);}
  if(!live)$("#previewBanner").hidden=false;
}
function shareUrl(id){
  const url=new URL(window.location.href);
  url.search="";url.hash="";url.searchParams.set("deal",id);
  return url.toString();
}
async function shareDeal(id,title){
  const url=shareUrl(id);
  const shareData={title:"Đi ăn "+title,text:"Tao tìm được món này ngon. Đi cùng không?",url};
  try{
    if(navigator.share){await navigator.share(shareData);return;}
    if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);toast("Đã copy link. Gửi vào nhóm nhé.");return;}
    const field=document.createElement("textarea");
    field.value=url;field.style.position="fixed";field.style.opacity="0";
    document.body.appendChild(field);field.select();
    const copied=document.execCommand("copy");field.remove();
    if(copied)toast("Đã copy link. Gửi vào nhóm nhé.");
    else toast("Không copy được link này.",true);
  }catch(error){
    if(error?.name!=="AbortError")toast("Chưa chia sẻ được. Thử lại nhé.",true);
  }
}
function renderMyInvites(){
  const host=$("#myDealsGrid");
  const items=owned.filter(item=>ownerMap()[item.id]&&item.origin==="community");
  $("#myCount").textContent=items.length?String(items.length):"";
  if(!items.length){
    host.innerHTML='<div class="empty-note"><span>Chưa có lời rủ nào.</span><small>Lần tới ăn được món ngon, ghi lại rồi gọi hội.</small></div>';
    return;
  }
  host.innerHTML=items.map(item=>{
    const closed=item.status==="closed";
    const location=[item.merchant_name,item.area_label&&item.area_label!=="Chưa ghi"?item.area_label:""].filter(Boolean).join(" · ");
    return '<article class="my-invite" id="mine-'+esc(item.id)+'">'
      +'<div class="my-invite-main"><h3>'+esc(item.title)+'</h3><p>'+esc(location)+'</p>'
      +(item.description?'<p class="my-note">'+esc(item.description)+'</p>':'')
      +'<small>'+Number(item.interest_count||0)+' người nhận lời</small></div>'
      +'<div class="my-invite-actions">'
      +(closed?'<span class="closed-label">Đã đóng</span>':'<button class="share-button" type="button" data-share-deal="'+esc(item.id)+'" data-title="'+esc(item.title)+'">Gửi lời rủ ↗</button>')
      +(closed?'':'<button class="close-invite" type="button" data-close-deal="'+esc(item.id)+'" data-token="'+esc(ownerMap()[item.id])+'">Đóng</button>')
      +'</div></article>';
  }).join("");
}
async function refreshMyInvites(){
  if(!live){owned=[];renderMyInvites();return;}
  const tokens=Object.values(ownerMap());
  if(!tokens.length){owned=[];renderMyInvites();return;}
  const {data,error}=await db.rpc("get_my_deals",{p_creator_tokens:tokens});
  if(error)throw error;
  owned=Array.isArray(data)?data:[];
  renderMyInvites();
}
function renderInvite(deal){
  const count=Number(deal.interest_count||0);
  const isMine=Boolean(ownerMap()[deal.id]);
  const closed=["closed","paused","connected"].includes(deal.status);
  const location=[deal.merchant_name,deal.area_label&&deal.area_label!=="Chưa ghi"?deal.area_label:""].filter(Boolean).join(" · ");
  const action=isMine
    ?'<button class="button button-dark" type="button" data-share-deal="'+esc(deal.id)+'" data-title="'+esc(deal.title)+'">Gửi link cho hội ↗</button>'
    :deal.joined_by_me
      ?'<button class="button button-joined" type="button" disabled>Đã nhận lời ✓</button>'
      :closed
        ?'<button class="button button-light" type="button" disabled>Lời rủ đã đóng</button>'
        :'<button class="button button-dark" type="button" data-join-deal="'+esc(deal.id)+'">Đi cùng tao</button>';
  $("#inviteContent").innerHTML='<article class="shared-invite">'
    +'<div class="shared-mark">🍜</div>'
    +'<p class="invite-kicker">'+(isMine?"LỜI RỦ CỦA MÀY":"MÀY ĐƯỢC RỦ ĐI ĂN")+'</p>'
    +'<h1>'+esc(deal.title)+'</h1>'
    +'<p class="shared-location">'+esc(location)+'</p>'
    +(deal.description?'<p class="shared-note">'+esc(deal.description)+'</p>':'')
    +'<p class="joined-count">'+count+' người đã nhận lời</p>'
    +action
    +'</article>';
}
async function refreshInvite(){
  if(!live){
    $("#inviteError").hidden=false;
    $("#inviteError").textContent="Chưa kết nối được dữ liệu.";
    return;
  }
  if(!inviteId){
    $("#inviteError").hidden=false;$("#inviteError").textContent="Link lời rủ không hợp lệ.";return;
  }
  const {data,error}=await db.rpc("get_deal_board",{
    p_origin:"community",p_category:"all",p_search:"",p_visitor_token:visitorToken()
  });
  if(error)throw error;
  const deal=Array.isArray(data?.deals)?data.deals.find(item=>item.id===inviteId):null;
  if(!deal){
    $("#inviteContent").innerHTML="";
    $("#inviteError").hidden=false;
    $("#inviteError").textContent="Không tìm thấy lời rủ này. Hỏi người gửi link mới nhé.";
    return;
  }
  $("#inviteError").hidden=true;
  renderInvite(deal);
}
function openCreate(){
  lastFocused=document.activeElement;
  $("#createMessage").textContent="";
  $("#createModal").hidden=false;
  document.body.classList.add("modal-open");
  setTimeout(()=>$("#dealTitle").focus(),50);
}
function closeCreate(){
  $("#createModal").hidden=true;document.body.classList.remove("modal-open");
  if(lastFocused?.focus)lastFocused.focus();
}
function clearForm(){
  $("#createDealForm").reset();
  $("#targetPeople").value="4";
}
async function createInvite(event){
  event.preventDefault();
  if(!live){$("#createMessage").textContent="Chưa kết nối được dữ liệu.";return;}
  const creator=uuid();
  const args={
    p_creator_token:creator,
    p_origin:"community",
    p_title:$("#dealTitle").value.trim(),
    p_category:"Món ngon",
    p_area_label:$("#dealArea").value.trim(),
    p_description:$("#dealDescription").value.trim(),
    p_target_people:4,
    p_target_price:"",
    p_merchant_name:$("#dealShopName").value.trim(),
    p_offer_price:"",
    p_available_quantity:null,
    p_expires_on:null,
    p_discussion_url:""
  };
  const button=$("#submitDeal");
  button.disabled=true;button.textContent="Đang tạo…";
  $("#createMessage").textContent="";
  try{
    const {data,error}=await db.rpc("create_deal",args);
    if(error)throw error;
    if(!data?.id)throw new Error("Không tạo được lời rủ.");
    saveOwner(data.id,creator);clearForm();closeCreate();
    await refreshMyInvites();
    toast("Có lời rủ mới. Gửi link cho hội nhé.");
    document.querySelector("#mine-"+CSS.escape(data.id))?.scrollIntoView({behavior:"smooth",block:"center"});
  }catch(error){
    $("#createMessage").textContent=error?.message||"Chưa tạo được lời rủ.";
    $("#createMessage").classList.add("error");
  }finally{
    button.disabled=false;button.textContent="Tạo lời rủ";
  }
}
async function joinInvite(id,button){
  if(!live)return toast("Chưa kết nối được dữ liệu.",true);
  button.disabled=true;button.textContent="Đang nhận lời…";
  try{
    const {error}=await db.rpc("join_deal",{p_deal_id:id,p_visitor_token:visitorToken()});
    if(error)throw error;
    await refreshInvite();
  }catch(error){
    toast(error?.message||"Chưa nhận lời được.",true);
    button.disabled=false;button.textContent="Đi cùng tao";
  }
}
async function closeInvite(id,token,button){
  button.disabled=true;button.textContent="Đang đóng…";
  try{
    const {error}=await db.rpc("update_deal_status",{p_deal_id:id,p_creator_token:token,p_status:"closed"});
    if(error)throw error;
    await refreshMyInvites();toast("Đã đóng lời rủ.");
  }catch(error){toast(error?.message||"Không đóng được lời rủ.",true);button.disabled=false;button.textContent="Đóng";}
}

if(inviteId){
  $("#homeView").hidden=true;
  $("#headerCreate").hidden=true;
  $("#inviteView").hidden=false;
  $("#inviteView").classList.add("invite-mode");
}else{
  $("#inviteView").hidden=true;
  $("#homeView").hidden=false;
}
connect();
visitorToken();
if(inviteId)refreshInvite().catch(error=>{$("#inviteError").hidden=false;$("#inviteError").textContent=error?.message||"Chưa mở được lời rủ.";});
else refreshMyInvites().catch(error=>{$("#loadError").hidden=false;$("#loadError").textContent=error?.message||"Chưa tải được lời rủ.";});

$$("[data-open-create]").forEach(button=>button.addEventListener("click",openCreate));
$("#closeCreate").addEventListener("click",closeCreate);
$("#cancelCreate").addEventListener("click",closeCreate);
$("#createModal").addEventListener("click",event=>{if(event.target===$("#createModal"))closeCreate();});
$("#createDealForm").addEventListener("submit",createInvite);
$("#myDealsGrid").addEventListener("click",event=>{
  const share=event.target.closest("[data-share-deal]");
  if(share){shareDeal(share.dataset.shareDeal,share.dataset.title);return;}
  const close=event.target.closest("[data-close-deal]");
  if(close)closeInvite(close.dataset.closeDeal,close.dataset.token,close);
});
$("#inviteContent").addEventListener("click",event=>{
  const join=event.target.closest("[data-join-deal]");
  if(join)joinInvite(join.dataset.joinDeal,join);
  const share=event.target.closest("[data-share-deal]");
  if(share)shareDeal(share.dataset.shareDeal,share.dataset.title);
});
document.addEventListener("keydown",event=>{
  if(event.key==="Escape"&&!$("#createModal").hidden)closeCreate();
});
window.setInterval(()=>{
  if(document.visibilityState!=="visible")return;
  if(inviteId)refreshInvite().catch(()=>{});
  else refreshMyInvites().catch(()=>{});
},45000);
document.addEventListener("visibilitychange",()=>{
  if(document.visibilityState!=="visible")return;
  if(inviteId)refreshInvite().catch(()=>{});
  else refreshMyInvites().catch(()=>{});
});
})();