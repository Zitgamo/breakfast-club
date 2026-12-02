(() => {
"use strict";

const $ = (selector, root=document) => root.querySelector(selector);
const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
const config = window.BREAKFAST_CONFIG || {};
let db = null;
let live = false;
let lastFocused = null;
let board = [];
let searchTimer = null;
const targetDefault = 10;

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
function esc(value){
  return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]));
}
function toast(message,error=false){
  const el=$("#toast");
  el.textContent=message;
  el.classList.toggle("error",error);
  el.classList.add("visible");
  clearTimeout(toast.timer);
  toast.timer=setTimeout(()=>el.classList.remove("visible"),3000);
}
function connect(){
  try{
    if(config.supabaseUrl&&config.supabaseAnonKey&&typeof window.supabase?.createClient==="function"){
      db=window.supabase.createClient(config.supabaseUrl,config.supabaseAnonKey,{
        auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
        global:{headers:{"x-client-info":"breakfast-club-click-to-demand"}}
      });
      live=true;
    }
  }catch(error){console.error("Supabase connection error",error);}
  if(!live)$("#previewBanner").hidden=false;
}
function normalized(value){
  return String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
}
function dealVisual(deal){
  const text=normalized([deal.title,deal.category,deal.description].join(" "));
  if(/pho/.test(text)){
    return {
      image:"https://images.pexels.com/photos/34683313/pexels-photo-34683313/free-photo-of-delicious-bowl-of-vietnamese-pho-on-rustic-table.jpeg?auto=compress&cs=tinysrgb&dpr=1&h=750&w=1260",
      icon:"🍜",label:"PHỞ"
    };
  }
  if(/ca phe|coffee|cafe/.test(text)){
    return {
      image:"https://images.pexels.com/photos/36433563/pexels-photo-36433563/free-photo-of-vietnamese-iced-coffee-and-flag-glass-on-rustic-table.jpeg?auto=compress&cs=tinysrgb&dpr=1&h=750&w=1260",
      icon:"☕",label:"CÀ PHÊ"
    };
  }
  return {image:"",icon:"🍜",label:"MÓN NGON"};
}
function renderDealCard(deal){
  const count=Number(deal.interest_count||0);
  const target=Math.max(1,Number(deal.target_people||targetDefault));
  const progress=Math.min(100,Math.round(count/target*100));
  const alreadyClicked=Boolean(deal.joined_by_me);
  const closed=["closed","paused","connected"].includes(deal.status);
  const visual=dealVisual(deal);
  const offer=deal.offer_price||"Đạt 10 lượt thì người đề xuất mang ý tưởng ưu đãi tới quán.";
  const image=visual.image
    ?'<img class="deal-cover-image" src="'+esc(visual.image)+'" alt="'+esc(deal.title)+'" loading="lazy">'
    :'<span class="deal-cover-placeholder" aria-hidden="true">'+visual.icon+'</span>';
  const disabled=alreadyClicked||closed;
  const buttonLabel=alreadyClicked
    ?"Bạn đã bấm rồi ✓"
    :closed
      ?"Món đã tạm dừng"
      :"BẤM ẢNH ĐỂ QUAN TÂM";
  const countLabel=count>=target
    ?"ĐÃ ĐỦ "+target+" LƯỢT"
    :"CÒN "+Math.max(0,target-count)+" LƯỢT NỮA";
  const location=[deal.merchant_name,deal.area_label&&deal.area_label!=="Chưa ghi"?deal.area_label:""].filter(Boolean).join(" · ");

  return '<article class="deal-card" id="deal-'+esc(deal.id)+'">'
    +'<button class="deal-cover" type="button" data-join-deal="'+esc(deal.id)+'" aria-label="'+esc(buttonLabel+" cho "+deal.title)+'" aria-pressed="'+(alreadyClicked?"true":"false")+'" '+(disabled?"disabled":"")+'>'
    +image
    +'<span class="deal-cover-shade"></span>'
    +'<span class="deal-cover-top"><span>'+visual.icon+' '+visual.label+'</span><span>MỐC '+target+' LƯỢT</span></span>'
    +'<span class="deal-cover-bottom">'
    +'<span class="deal-count-row"><b>'+count+'</b><span>/ '+target+' lượt quan tâm</span></span>'
    +'<span class="deal-progress"><i style="width:'+progress+'%"></i></span>'
    +'<span class="deal-tap-label">'+buttonLabel+'</span>'
    +'</span>'
    +'</button>'
    +'<div class="deal-card-body">'
    +'<p class="deal-location">'+esc(location)+'</p>'
    +'<h3>'+esc(deal.title)+'</h3>'
    +(deal.description?'<p class="deal-description">'+esc(deal.description)+'</p>':'')
    +'<div class="deal-price"><small>GIÁ NIÊM YẾT</small><b>'+esc(deal.target_price||"Chưa cập nhật")+'</b></div>'
    +'<div class="deal-offer"><small>ĐỀ XUẤT KHI ĐỦ 10 LƯỢT</small><b>'+esc(offer)+'</b><span>Chưa phải ưu đãi được quán xác nhận.</span></div>'
    +'<p class="deal-count-caption">'+esc(countLabel)+'</p>'
    +'</div>'
    +'</article>';
}
function renderBoard(data){
  board=Array.isArray(data?.deals)?data.deals:[];
  $("#dealCount").textContent=board.length?board.length+" món":"";
  $("#dealGrid").innerHTML=board.map(renderDealCard).join("");
  $("#dealGrid").hidden=board.length===0;
  $("#emptyState").hidden=board.length>0;
  $("#loadError").hidden=true;
}
async function refreshBoard(){
  if(!live){
    $("#dealGrid").hidden=true;
    $("#emptyState").hidden=true;
    $("#loadError").hidden=false;
    $("#loadError").textContent="Chưa kết nối được dữ liệu. Thử tải lại trang.";
    return;
  }
  const {data,error}=await db.rpc("get_deal_board",{
    p_origin:"community",
    p_category:"all",
    p_search:"",
    p_visitor_token:visitorToken()
  });
  if(error)throw error;
  renderBoard(data);
}
function showLoadError(error){
  console.error(error);
  $("#loadError").hidden=false;
  $("#loadError").textContent=error?.message||"Chưa tải được danh sách món. Thử tải lại trang.";
}
function openCreate(){
  lastFocused=document.activeElement;
  $("#createMessage").textContent="";
  $("#createMessage").classList.remove("error");
  $("#createModal").hidden=false;
  document.body.classList.add("modal-open");
  setTimeout(()=>$("#dealTitle").focus(),50);
}
function closeCreate(){
  $("#createModal").hidden=true;
  document.body.classList.remove("modal-open");
  if(lastFocused?.focus)lastFocused.focus();
}
function clearForm(){
  $("#createDealForm").reset();
  $("#dealCategory").value="Món ngon";
  $("#targetPeople").value=String(targetDefault);
  $("#dealOffer").value="Tặng 1 hột gà cho mỗi tô";
}
async function createDeal(event){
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
    p_target_people:targetDefault,
    p_target_price:$("#dealTargetPrice").value.trim(),
    p_merchant_name:$("#dealShopName").value.trim(),
    p_offer_price:$("#dealOffer").value.trim(),
    p_available_quantity:null,
    p_expires_on:null,
    p_discussion_url:""
  };
  const button=$("#submitDeal");
  button.disabled=true;
  button.textContent="Đang đăng…";
  $("#createMessage").textContent="";
  try{
    const {data,error}=await db.rpc("create_deal",args);
    if(error)throw error;
    if(!data?.id)throw new Error("Không tạo được món.");
    clearForm();
    closeCreate();
    await refreshBoard();
    toast("Đã đưa món lên bảng.");
    document.querySelector("#deal-"+CSS.escape(data.id))?.scrollIntoView({behavior:"smooth",block:"center"});
  }catch(error){
    $("#createMessage").textContent=error?.message||"Chưa đăng được món.";
    $("#createMessage").classList.add("error");
  }finally{
    button.disabled=false;
    button.innerHTML='Đăng món <span>↗</span>';
  }
}
async function registerClick(id,button){
  if(!live)return toast("Chưa kết nối được dữ liệu.",true);
  if(button.disabled)return;
  button.disabled=true;
  const label=button.querySelector(".deal-tap-label");
  const original=label?.textContent||"";
  if(label)label.textContent="ĐANG GHI NHẬN…";
  button.setAttribute("aria-busy","true");
  try{
    const {data,error}=await db.rpc("join_deal",{
      p_deal_id:id,
      p_visitor_token:visitorToken()
    });
    if(error)throw error;
    await refreshBoard();
    toast(data?.inserted===false
      ?"Lượt của mày đã được tính từ trước rồi."
      :"Đã cộng 1 lượt quan tâm. Không phát sinh đơn hàng.");
  }catch(error){
    toast(error?.message||"Chưa ghi nhận được lượt bấm.",true);
    if(button.isConnected){
      button.disabled=false;
      button.removeAttribute("aria-busy");
      if(label)label.textContent=original;
    }
  }
}
function registerHeroClick(kind,button){
  const pattern=kind==="pho"?/pho/:/ca phe|coffee|cafe/;
  const match=board.find(item=>pattern.test(normalized([item.title,item.category].join(" "))));
  if(!match){
    toast(kind==="pho"
      ?"Phở bò chưa được đăng kèm giá niêm yết nên chưa tính lượt."
      :"Cà phê sữa đá chưa được đăng kèm giá niêm yết nên chưa tính lượt.",true);
    return;
  }
  if(match.joined_by_me){
    toast("Lượt của mày đã được tính từ trước rồi.");
    return;
  }
  if(["closed","paused","connected"].includes(match.status)){
    toast("Món này đang tạm dừng nhận lượt.",true);
    return;
  }
  registerClick(match.id,button);
}

connect();
visitorToken();
refreshBoard().catch(showLoadError);

$$("[data-open-create]").forEach(button=>button.addEventListener("click",openCreate));
$("#closeCreate").addEventListener("click",closeCreate);
$("#cancelCreate").addEventListener("click",closeCreate);
$("#createModal").addEventListener("click",event=>{
  if(event.target===$("#createModal"))closeCreate();
});
$("#createDealForm").addEventListener("submit",createDeal);
$("#dealGrid").addEventListener("click",event=>{
  const button=event.target.closest("[data-join-deal]");
  if(button)registerClick(button.dataset.joinDeal,button);
});
$("#heroGallery").addEventListener("click",event=>{
  const button=event.target.closest("[data-hero-food]");
  if(button)registerHeroClick(button.dataset.heroFood,button);
});
document.addEventListener("keydown",event=>{
  if(event.key==="Escape"&&!$("#createModal").hidden)closeCreate();
});
window.setInterval(()=>{
  if(document.visibilityState==="visible")refreshBoard().catch(showLoadError);
},45000);
document.addEventListener("visibilitychange",()=>{
  if(document.visibilityState==="visible")refreshBoard().catch(showLoadError);
});
})();