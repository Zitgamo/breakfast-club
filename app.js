(() => {
"use strict";
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const config=window.BREAKFAST_CONFIG||{};
let db=null,live=false,lastFocused=null,board=[],ownerDeals=[],searchTimer=null;
const targetDefault=10,ownerStorageKey="bc_creator_deals";
function uuid(){if(window.crypto?.randomUUID)return window.crypto.randomUUID();return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const r=Math.random()*16|0;return c==="x"?r:(r&3|8).toString(16);});}
function visitorToken(){let t=localStorage.getItem("bc_visitor_token");if(!t){t=uuid();localStorage.setItem("bc_visitor_token",t);}return t;}
function creatorDealMap(){try{const v=JSON.parse(localStorage.getItem(ownerStorageKey)||"{}");if(!v||typeof v!=="object"||Array.isArray(v))return {};return Object.fromEntries(Object.entries(v).filter(([id,t])=>/^[0-9a-f-]{36}$/i.test(id)&&/^[0-9a-f-]{36}$/i.test(String(t))));}catch{return {};}}
function rememberCreatorDeal(id,token){try{const m=creatorDealMap();m[id]=token;localStorage.setItem(ownerStorageKey,JSON.stringify(m));return true;}catch(e){console.warn("Could not save deal-owner capability in this browser.",e);return false;}}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]));}
function safeExternalHref(v){const u=String(v||"").trim();return /^https:\/\/[^\s"'<>]+$/i.test(u)?esc(u):"";}
function toast(msg,error=false){const el=$("#toast");el.textContent=msg;el.classList.toggle("error",error);el.classList.add("visible");clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove("visible"),3000);}
function connect(){try{if(config.supabaseUrl&&config.supabaseAnonKey&&typeof window.supabase?.createClient==="function"){db=window.supabase.createClient(config.supabaseUrl,config.supabaseAnonKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{headers:{"x-client-info":"breakfast-club-deal-marketplace"}}});live=true;}}catch(e){console.error("Supabase connection error",e);}if(!live)$("#previewBanner").hidden=false;}
function normalized(v){return String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();}
function dealVisual(d){const t=normalized([d.title,d.category,d.description].join(" "));if(/pho/.test(t))return {image:"https://images.pexels.com/photos/34683313/pexels-photo-34683313/free-photo-of-delicious-bowl-of-vietnamese-pho-on-rustic-table.jpeg?auto=compress&cs=tinysrgb&dpr=1&h=750&w=1260",icon:"🍜",label:"PHỞ"};if(/ca phe|coffee|cafe/.test(t))return {image:"https://images.pexels.com/photos/36433563/pexels-photo-36433563/free-photo-of-vietnamese-iced-coffee-and-flag-glass-on-rustic-table.jpeg?auto=compress&cs=tinysrgb&dpr=1&h=750&w=1260",icon:"☕",label:"CÀ PHÊ"};return {image:"",icon:"🍜",label:"MÓN NGON"};}
function statusLabel(s){return ({gathering:"Đang tìm người",negotiating:"Đang thương lượng",connected:"Đã kết nối",paused:"Tạm dừng",closed:"Đã kết thúc"})[s]||"Đang tìm người";}
function renderDealCard(d){
 const count=Number(d.interest_count||0),target=Math.max(1,Number(d.target_people||targetDefault)),progress=Math.min(100,Math.round(count/target*100));
 const joined=Boolean(d.joined_by_me),closed=["closed","paused","connected"].includes(d.status),merchant=d.origin==="merchant",visual=dealVisual(d);
 const offer=d.offer_price||(merchant?"Người đăng chưa ghi điều kiện ưu đãi.":"Đủ lượt thì người đề xuất mang ý tưởng này tới quán.");
 const image=visual.image?'<img class="deal-cover-image" src="'+esc(visual.image)+'" alt="'+esc(d.title)+'" loading="lazy">':'<span class="deal-cover-placeholder" aria-hidden="true">'+visual.icon+'</span>';
 const tap=joined?"Bạn đã bấm rồi ✓":closed?"Deal đã tạm dừng":"BẤM ẢNH ĐỂ QUAN TÂM";
 const remaining=count>=target?"ĐÃ ĐỦ "+target+" LƯỢT":"CÒN "+Math.max(0,target-count)+" LƯỢT NỮA";
 const location=[d.merchant_name,d.area_label&&d.area_label!=="Chưa ghi"?d.area_label:""].filter(Boolean).join(" · ");
 const href=joined?safeExternalHref(d.discussion_url):"";
 const link=href?'<a class="deal-discussion-link" href="'+href+'" target="_blank" rel="noopener noreferrer">Vào nhóm trao đổi ↗</a>':"";
 const note=merchant?"Thông tin do người đăng cung cấp; xác nhận trực tiếp với quán trước khi giao dịch.":"Đây là đề xuất của thành viên, chưa phải ưu đãi quán đã xác nhận.";
 return '<article class="deal-card" id="deal-'+esc(d.id)+'">'
 +'<button class="deal-cover" type="button" data-join-deal="'+esc(d.id)+'" aria-label="'+esc(tap+" cho "+d.title)+'" aria-pressed="'+(joined?"true":"false")+'" '+((joined||closed)?"disabled":"")+'>'
 +image+'<span class="deal-cover-shade"></span><span class="deal-cover-top"><span>'+visual.icon+' '+visual.label+'</span><span>MỐC '+target+' LƯỢT</span></span>'
 +'<span class="deal-cover-bottom"><span class="deal-count-row"><b>'+count+'</b><span>/ '+target+' lượt quan tâm</span></span><span class="deal-progress"><i style="width:'+progress+'%"></i></span><span class="deal-tap-label">'+tap+'</span></span></button>'
 +'<div class="deal-card-body"><div class="deal-meta-row"><span class="deal-origin-pill '+(merchant?"merchant":"community")+'">'+(merchant?"QUÁN / NHÀ CUNG CẤP":"CỘNG ĐỒNG")+'</span><span class="deal-status-pill">'+esc(statusLabel(d.status))+'</span></div>'
 +'<p class="deal-location">'+esc(location)+'</p><h3>'+esc(d.title)+'</h3>'
 +(d.description?'<p class="deal-description">'+esc(d.description)+'</p>':"")
 +'<div class="deal-price"><small>GIÁ NIÊM YẾT / GIÁ HIỆN TẠI</small><b>'+esc(d.target_price||"Chưa cập nhật")+'</b></div>'
 +'<div class="deal-offer"><small>'+(merchant?"ĐIỀU KIỆN ƯU ĐÃI NGƯỜI ĐĂNG NÊU":"Ý TƯỞNG ƯU ĐÃI ĐỀ XUẤT")+'</small><b>'+esc(offer)+'</b><span>'+esc(note)+'</span></div>'
 +'<p class="deal-count-caption">'+esc(remaining)+'</p>'+link+'</div></article>';
}
function updateFilterButtons(){const selected=$("#dealOriginFilter").value;$$("[data-board-origin]").forEach(b=>{const active=b.dataset.boardOrigin===selected;b.classList.toggle("active",active);b.setAttribute("aria-pressed",active?"true":"false");});}
function renderBoard(data){board=Array.isArray(data?.deals)?data.deals:[];$("#dealCount").textContent=Number(data?.total??board.length)+" deal";$("#dealGrid").innerHTML=board.map(renderDealCard).join("");$("#dealGrid").hidden=board.length===0;$("#emptyState").hidden=board.length>0;$("#loadError").hidden=true;updateFilterButtons();}
async function refreshBoard(){if(!live){$("#dealGrid").hidden=true;$("#emptyState").hidden=true;$("#loadError").hidden=false;$("#loadError").textContent="Chưa kết nối được dữ liệu. Thử tải lại trang.";return;}const {data,error}=await db.rpc("get_deal_board",{p_origin:$("#dealOriginFilter").value,p_category:"all",p_search:$("#dealSearch").value.trim(),p_visitor_token:visitorToken()});if(error)throw error;renderBoard(data);}
function showLoadError(e){console.error(e);$("#loadError").hidden=false;$("#loadError").textContent=e?.message||"Chưa tải được danh sách deal. Thử tải lại trang.";}
function openCreate(){lastFocused=document.activeElement;$("#createMessage").textContent="";$("#createMessage").classList.remove("error");$("#createModal").hidden=false;document.body.classList.add("modal-open");setTimeout(()=>$("#dealTitle").focus(),50);}
function closeCreate(){$("#createModal").hidden=true;document.body.classList.remove("modal-open");if(lastFocused?.focus)lastFocused.focus();}
function updateCreateFormMode(){const merchant=$("#dealOrigin").value==="merchant";$("#createTitle").textContent=merchant?"Quán đăng ưu đãi":"Đề xuất món lên bảng";$("#createIntro").textContent=merchant?"Nhập giá đang bán và điều kiện ưu đãi do quán cung cấp. Người xem sẽ xác nhận trực tiếp trước khi giao dịch.":"Nhập đúng giá niêm yết. Ưu đãi là ý tưởng để người đề xuất mang tới quán khi đủ lượt." ;$("#dealShopNameLabel").textContent=merchant?"Tên quán / nhà cung cấp":"Tên quán muốn thương lượng";$("#dealOfferLabel").textContent=merchant?"Ưu đãi / điều kiện quán công bố":"Ưu đãi muốn đề xuất khi đủ 10 lượt";$("#dealOffer").required=merchant;$("#dealOffer").placeholder=merchant?"Ví dụ: Tặng 1 hột gà mỗi tô khi đủ 10 khách":"Ví dụ: Tặng 1 hột gà cho mỗi tô";if(merchant&&$("#dealOffer").value==="Tặng 1 hột gà cho mỗi tô")$("#dealOffer").value="";if(!merchant&&!$("#dealOffer").value)$("#dealOffer").value="Tặng 1 hột gà cho mỗi tô";}
function clearForm(){$("#createDealForm").reset();$("#dealOrigin").value="community";$("#dealCategory").value="Món ngon";$("#targetPeople").value=String(targetDefault);$("#dealOffer").value="Tặng 1 hột gà cho mỗi tô";updateCreateFormMode();}
async function createDeal(event){
 event.preventDefault();if(!live){$("#createMessage").textContent="Chưa kết nối được dữ liệu.";return;}
 const origin=$("#dealOrigin").value,creator=uuid();
 const args={p_creator_token:creator,p_origin:origin,p_title:$("#dealTitle").value.trim(),p_category:"Món ngon",p_area_label:$("#dealArea").value.trim(),p_description:$("#dealDescription").value.trim(),p_target_people:targetDefault,p_target_price:$("#dealTargetPrice").value.trim(),p_merchant_name:$("#dealShopName").value.trim(),p_offer_price:$("#dealOffer").value.trim(),p_available_quantity:null,p_expires_on:null,p_discussion_url:""};
 const button=$("#submitDeal");button.disabled=true;button.textContent="Đang đăng…";$("#createMessage").textContent="";
 try{const {data,error}=await db.rpc("create_deal",args);if(error)throw error;if(!data?.id)throw new Error("Không tạo được deal.");const saved=rememberCreatorDeal(data.id,creator);clearForm();closeCreate();$("#dealOriginFilter").value="all";$("#dealSearch").value="";refreshBoard().catch(showLoadError);toast(saved?"Đã đăng deal. Mã quản lý được lưu trên trình duyệt này.":"Deal đã đăng nhưng không lưu được quyền quản lý; đừng xóa dữ liệu trình duyệt.",!saved);setTimeout(()=>document.querySelector("#deal-"+CSS.escape(data.id))?.scrollIntoView({behavior:"smooth",block:"center"}),150);}
 catch(e){$("#createMessage").textContent=e?.message||"Chưa đăng được deal.";$("#createMessage").classList.add("error");}
 finally{button.disabled=false;button.innerHTML='Đăng lên bảng <span>↗</span>';}
}
function renderOwnerDeals(data){
 ownerDeals=Array.isArray(data)?data:[];const owned=creatorDealMap();
 if(!ownerDeals.length){$("#ownerDealsGrid").innerHTML="";$("#ownerDealsGrid").hidden=true;$("#ownerEmpty").hidden=false;$("#ownerEmpty").textContent=Object.keys(owned).length?"Chưa tải được deal nào trong trình duyệt này.":"Chưa có deal nào được tạo từ trình duyệt này. Khi đăng deal, quyền quản lý sẽ được lưu tại đây.";return;}
 $("#ownerEmpty").hidden=true;$("#ownerDealsGrid").hidden=false;
 $("#ownerDealsGrid").innerHTML=ownerDeals.map(d=>{
  const target=Math.max(1,Number(d.target_people||targetDefault)),count=Number(d.interest_count||0);
  const opts=["gathering","negotiating","connected","paused","closed"].map(s=>'<option value="'+s+'" '+(d.status===s?"selected":"")+'>'+statusLabel(s)+'</option>').join("");
  return '<article class="owner-deal-card" data-owner-card="'+esc(d.id)+'"><div class="owner-deal-heading"><div><span class="owner-deal-origin">'+(d.origin==="merchant"?"Quán / nhà cung cấp":"Cộng đồng")+'</span><h3>'+esc(d.title)+'</h3><p>'+esc(d.merchant_name||d.area_label||"")+' · '+count+'/'+target+' lượt quan tâm</p></div><span class="deal-status-pill">'+esc(statusLabel(d.status))+'</span></div>'
  +'<div class="owner-deal-field"><label for="owner-status-'+esc(d.id)+'">Trạng thái deal</label><div class="owner-deal-inline"><select id="owner-status-'+esc(d.id)+'" data-owner-status="'+esc(d.id)+'">'+opts+'</select><button class="button button-dark" type="button" data-save-owner-status="'+esc(d.id)+'">Lưu</button></div></div>'
  +'<div class="owner-deal-field"><label for="owner-link-'+esc(d.id)+'">Link nhóm trao đổi (HTTPS)</label><div class="owner-deal-inline"><input id="owner-link-'+esc(d.id)+'" type="url" inputmode="url" placeholder="https://..." value="'+esc(d.discussion_url||"")+'" data-owner-link="'+esc(d.id)+'"><button class="button button-light" type="button" data-save-owner-link="'+esc(d.id)+'">Lưu link</button></div><small>Người đã bấm quan tâm mới thấy link này. Đừng đưa số điện thoại hoặc thông tin riêng tư vào mô tả công khai.</small></div></article>';
 }).join("");
}
async function refreshOwnerDeals(){if(!live){$("#ownerEmpty").hidden=false;$("#ownerEmpty").textContent="Chưa kết nối được dữ liệu.";return;}const tokens=[...new Set(Object.values(creatorDealMap()))];if(!tokens.length){renderOwnerDeals([]);return;}const {data,error}=await db.rpc("get_my_deals",{p_creator_tokens:tokens});if(error)throw error;renderOwnerDeals(data);}
function openOwner(){lastFocused=document.activeElement;$("#ownerModal").hidden=false;document.body.classList.add("modal-open");refreshOwnerDeals().catch(e=>{$("#ownerEmpty").hidden=false;$("#ownerEmpty").textContent=e?.message||"Chưa tải được deal của mày." ;$("#ownerDealsGrid").hidden=true;});}
function closeOwner(){$("#ownerModal").hidden=true;document.body.classList.remove("modal-open");if(lastFocused?.focus)lastFocused.focus();}
async function saveOwnerStatus(id,button){const token=creatorDealMap()[id],select=$('[data-owner-status="'+CSS.escape(id)+'"]');if(!token||!select)return toast("Không tìm thấy quyền quản lý deal trên trình duyệt này.",true);button.disabled=true;const old=button.textContent;button.textContent="Đang lưu…";try{const {error}=await db.rpc("update_deal_status",{p_deal_id:id,p_creator_token:token,p_status:select.value});if(error)throw error;await Promise.all([refreshBoard(),refreshOwnerDeals()]);toast("Đã cập nhật trạng thái deal.");}catch(e){toast(e?.message||"Chưa cập nhật được trạng thái.",true);}finally{button.disabled=false;button.textContent=old;}}
async function saveOwnerLink(id,button){const token=creatorDealMap()[id],input=$('[data-owner-link="'+CSS.escape(id)+'"]');if(!token||!input)return toast("Không tìm thấy quyền quản lý deal trên trình duyệt này.",true);const url=input.value.trim();if(url&&!/^https:\/\/[^\s]+$/i.test(url))return toast("Link trao đổi phải bắt đầu bằng https://.",true);button.disabled=true;const old=button.textContent;button.textContent="Đang lưu…";try{const {error}=await db.rpc("set_deal_discussion_url",{p_deal_id:id,p_creator_token:token,p_discussion_url:url});if(error)throw error;await Promise.all([refreshBoard(),refreshOwnerDeals()]);toast(url?"Đã lưu link. Người đã quan tâm mới thấy link này.":"Đã gỡ link trao đổi.");}catch(e){toast(e?.message||"Chưa lưu được link.",true);}finally{button.disabled=false;button.textContent=old;}}
async function registerClick(id,button){if(!live)return toast("Chưa kết nối được dữ liệu.",true);if(button.disabled)return;button.disabled=true;const label=button.querySelector(".deal-tap-label"),original=label?.textContent||"";if(label)label.textContent="ĐANG GHI NHẬN…";button.setAttribute("aria-busy","true");try{const {data,error}=await db.rpc("join_deal",{p_deal_id:id,p_visitor_token:visitorToken()});if(error)throw error;await refreshBoard();toast(data?.inserted===false?"Lượt của mày đã được tính từ trước rồi.":"Đã cộng 1 lượt quan tâm. Đây chưa phải đơn hàng.");}catch(e){toast(e?.message||"Chưa ghi nhận được lượt bấm.",true);if(button.isConnected){button.disabled=false;button.removeAttribute("aria-busy");if(label)label.textContent=original;}}}
function registerHeroClick(kind,button){const pattern=kind==="pho"?/pho/:/ca phe|coffee|cafe/,match=board.find(d=>pattern.test(normalized([d.title,d.category].join(" "))));if(!match)return toast(kind==="pho"?"Chưa có deal phở đang hiển thị để tính lượt.":"Chưa có deal cà phê đang hiển thị để tính lượt.",true);if(match.joined_by_me)return toast("Lượt của mày đã được tính từ trước rồi.");if(["closed","paused","connected"].includes(match.status))return toast("Deal này đang tạm dừng nhận lượt.",true);registerClick(match.id,button);}
connect();visitorToken();refreshBoard().catch(showLoadError);
$$("[data-open-create]").forEach(b=>b.addEventListener("click",openCreate));
$("#openOwnerDeals").addEventListener("click",openOwner);
$("#closeCreate").addEventListener("click",closeCreate);$("#cancelCreate").addEventListener("click",closeCreate);$("#closeOwner").addEventListener("click",closeOwner);
$("#createModal").addEventListener("click",e=>{if(e.target===$("#createModal"))closeCreate();});
$("#ownerModal").addEventListener("click",e=>{if(e.target===$("#ownerModal"))closeOwner();});
$("#createDealForm").addEventListener("submit",createDeal);$("#dealOrigin").addEventListener("change",updateCreateFormMode);
$("#dealOriginFilter").addEventListener("change",()=>{updateFilterButtons();refreshBoard().catch(showLoadError);});
$("#dealSearch").addEventListener("input",()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>refreshBoard().catch(showLoadError),300);});
$("#boardFilters").addEventListener("click",e=>{const b=e.target.closest("[data-board-origin]");if(!b)return;$("#dealOriginFilter").value=b.dataset.boardOrigin;updateFilterButtons();refreshBoard().catch(showLoadError);});
$("#dealGrid").addEventListener("click",e=>{const b=e.target.closest("[data-join-deal]");if(b)registerClick(b.dataset.joinDeal,b);});
$("#heroGallery").addEventListener("click",e=>{const b=e.target.closest("[data-hero-food]");if(b)registerHeroClick(b.dataset.heroFood,b);});
$("#ownerDealsGrid").addEventListener("click",e=>{const s=e.target.closest("[data-save-owner-status]"),l=e.target.closest("[data-save-owner-link]");if(s)saveOwnerStatus(s.dataset.saveOwnerStatus,s);if(l)saveOwnerLink(l.dataset.saveOwnerLink,l);});
document.addEventListener("keydown",e=>{if(e.key==="Escape"){if(!$("#ownerModal").hidden)closeOwner();else if(!$("#createModal").hidden)closeCreate();}});
window.setInterval(()=>{if(document.visibilityState==="visible"){refreshBoard().catch(showLoadError);if(!$("#ownerModal").hidden)refreshOwnerDeals().catch(e=>{$("#ownerEmpty").hidden=false;$("#ownerEmpty").textContent=e?.message||"Chưa tải được deal của mày.";});}},45000);
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){refreshBoard().catch(showLoadError);if(!$("#ownerModal").hidden)refreshOwnerDeals().catch(e=>{$("#ownerEmpty").hidden=false;$("#ownerEmpty").textContent=e?.message||"Chưa tải được deal của mày.";});}});
updateCreateFormMode();
})();