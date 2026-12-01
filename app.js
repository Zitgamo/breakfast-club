(() => {
"use strict";
const $ = s => document.querySelector(s);
const config = window.BREAKFAST_CONFIG || {};
let db = null;
let live = false;
let initError = null;
try {
 const sdk = window.supabase;
 if (config.supabaseUrl && config.supabaseAnonKey && typeof sdk?.createClient === "function") {
  db = sdk.createClient(config.supabaseUrl, config.supabaseAnonKey, {
   auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
   global: { headers: { "x-client-info": "breakfast-club-web" } }
  });
  live = true;
 } else {
  initError = !sdk ? "Supabase SDK chưa tải được từ CDN." : "Thiếu URL hoặc publishable key trong config.js.";
 }
} catch (error) {
 initError = error?.message || "Không khởi tạo được Supabase client.";
 console.error("Breakfast Club: Supabase initialization failed", error);
}
if (!live) {
 $("#previewStrip").hidden = false;
 $("#previewStrip").setAttribute("title", initError || "Đang chạy dữ liệu cục bộ.");
 console.warn("Breakfast Club is in local preview mode:", initError);
}
let target = 10;
let summary = {total:0,pickup:0,delivery:0,stage:"collecting"};
let timePoll = {close_order:0,delivery_by_730:0,total:0};
const stages = {collecting:"ĐANG GOM QUAN TÂM",negotiating:"ĐANG THƯƠNG LƯỢNG",confirmed:"QUÁN ĐÃ ĐỒNG Ý",paused:"TẠM DỪNG"};


function token(){
 const key="bc_visitor_token"; let value=localStorage.getItem(key);
 if(!value){value=crypto.randomUUID?crypto.randomUUID():"xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==="x"?r:(r&3|8)).toString(16)});localStorage.setItem(key,value);}
 return value;
}
function rows(){try{return JSON.parse(localStorage.getItem("bc_preview_signups")||"[]")}catch{return[]}}
async function syncPreviewSignups(){
 if(!live)return;
 const pending=rows();
 if(!pending.length)return;
 for(const row of pending){
  if(!row?.token||!["pickup","delivery"].includes(row.fulfillment))continue;
  const {error}=await db.rpc("register_interest",{p_visitor_token:row.token,p_fulfillment:row.fulfillment});
  if(error)throw error;
 }
 localStorage.removeItem("bc_preview_signups");
 localStorage.removeItem("bc_preview_stage");
}
function render(){
 const total=Number(summary.total||0); target=Math.max(1,Number(summary.target||10));
 $("#totalCount").textContent=total;$("#targetCount").textContent=target;
 $("#progressValue").style.width=Math.min(100,total/target*100)+"%";
 $("#stageLabel").textContent=stages[summary.stage]||stages.collecting;
 $("#progressMessage").textContent=total>=target?"Đã đủ tín hiệu để bắt đầu thương lượng với quán. Chưa phải đơn hàng.":"Còn "+(target-total)+" lượt quan tâm nữa để đủ mốc bắt đầu thương lượng với quán.";
 $("#opsTotal").textContent=total;$("#opsTarget").textContent=target;$("#opsPickup").textContent=summary.pickup||0;$("#opsDelivery").textContent=summary.delivery||0;$("#opsStage").textContent=stages[summary.stage]||stages.collecting;
 document.querySelectorAll("[data-stage]").forEach(b=>b.classList.toggle("active",b.dataset.stage===summary.stage));
}
async function refresh(){
 if(!live){const r=rows();summary={total:r.length,pickup:r.filter(x=>x.fulfillment==="pickup").length,delivery:r.filter(x=>x.fulfillment==="delivery").length,stage:localStorage.getItem("bc_preview_stage")||"collecting"};render();await refreshTimePoll();return;}
 const {data,error}=await db.rpc("get_interest_summary");if(error)throw error;summary=data||summary;render();renderOffer(summary.offer,summary.stage);await refreshTimePoll();
}
function renderTimePoll(){
 const total=Number(timePoll.total||0);
 const close=Number(timePoll.close_order||0);
 const delivery=Number(timePoll.delivery_by_730||0);
 $("#pollCloseCount").textContent=close;
 $("#pollDeliveryCount").textContent=delivery;
 $("#pollTotal").textContent=total+" lượt bình chọn";
 $("#pollCloseBar").style.width=(total?close/total*100:0)+"%";
 $("#pollDeliveryBar").style.width=(total?delivery/total*100:0)+"%";
 $("#pollResults").hidden=false;
 const selected=localStorage.getItem("bc_730_poll_choice");
 document.querySelectorAll("[data-poll-choice]").forEach(button=>{
  const active=button.dataset.pollChoice===selected;
  button.classList.toggle("selected",active);
  button.setAttribute("aria-pressed",active?"true":"false");
 });
}
async function refreshTimePoll(){
 if(!live){
  let votes={};try{votes=JSON.parse(localStorage.getItem("bc_730_poll_preview")||"{}")}catch{}
  const values=Object.values(votes);
  timePoll={close_order:values.filter(v=>v==="close_order").length,delivery_by_730:values.filter(v=>v==="delivery_by_730").length,total:values.length};
  renderTimePoll();return;
 }
 const {data,error}=await db.rpc("get_order_time_poll");
 if(error)throw error;
 timePoll=data||timePoll;renderTimePoll();
}
async function castTimePoll(choice){
 const buttons=document.querySelectorAll("[data-poll-choice]");
 buttons.forEach(button=>button.disabled=true);
 $("#pollFeedback").textContent="Đang ghi nhận lựa chọn…";
 try{
  const id=token();
  if(live){
   const {data,error}=await db.rpc("cast_order_time_vote",{p_visitor_token:id,p_choice:choice});
   if(error)throw error;
   localStorage.setItem("bc_730_poll_choice",choice);
   await refreshTimePoll();
   $("#pollFeedback").textContent=data?.changed?"Đã ghi nhận lựa chọn của bạn. Có thể đổi phiếu bất cứ lúc nào.":"Lựa chọn của bạn đã được ghi nhận.";
  }else{
   let votes={};try{votes=JSON.parse(localStorage.getItem("bc_730_poll_preview")||"{}")}catch{}
   votes[id]=choice;localStorage.setItem("bc_730_poll_preview",JSON.stringify(votes));
   localStorage.setItem("bc_730_poll_choice",choice);
   await refreshTimePoll();
   $("#pollFeedback").textContent="Đã lưu lựa chọn trong bản xem trước trên thiết bị này. Chưa gửi lên hệ thống chung.";
  }
 }catch(error){$("#pollFeedback").textContent=error.message||"Chưa ghi nhận được. Thử lại nhé."}
 finally{buttons.forEach(button=>button.disabled=false)}
}
document.querySelectorAll("[data-poll-choice]").forEach(button=>button.addEventListener("click",()=>castTimePoll(button.dataset.pollChoice)));
function feedback(message,error=false){$("#joinFeedback").textContent=message;$("#joinFeedback").style.color=error?"#bd5d3a":""}
function renderSelection(choice){
 document.querySelectorAll(".choice").forEach(button=>{
  const active=button.dataset.fulfillment===choice;
  button.classList.toggle("selected",active);
  button.setAttribute("aria-pressed",active?"true":"false");
 });
}
function getLocalSelection(){
 const id=localStorage.getItem("bc_visitor_token");
 return id ? rows().find(row=>row.token===id)?.fulfillment : null;
}
function renderOffer(offer,stage){
 const card=$("#offerCard");card.hidden=stage!=="confirmed";
 const claim=$("#myPassCard");if(claim)claim.hidden=stage!=="confirmed";
 if(stage!=="confirmed")return;
 $("#publicOfferPrice").textContent=offer?.price_text||"Đang cập nhật";
 $("#publicOfferPickup").textContent=offer?.pickup_window||"Đang cập nhật";
 $("#publicOfferDelivery").textContent=offer?.delivery_info||"Đang cập nhật";
 $("#publicOfferNote").textContent=offer?.public_note||"Quán đã đồng ý hợp tác. Thông tin chi tiết sẽ được cập nhật sau.";
}
async function checkMyPass(){
 const out=$("#myPassResult");if(!live){out.textContent="Chưa kết nối hệ thống chung.";return}
 out.textContent="Đang kiểm tra…";
 try{const {data,error}=await db.rpc("get_my_breakfast_pass",{p_visitor_token:token()});if(error)throw error;
 if(!data){out.textContent="Chưa có pass cho lượt đăng ký này. Khi quản trị viên phát mã, mã sẽ hiện tại đây.";return}
 out.textContent=data.code+" · "+(data.fulfillment==="delivery"?"Giao tận nơi":"Tự lấy tại quán")+(data.redeemed_at?" · Đã sử dụng":" · Chưa sử dụng");
 }catch(e){out.textContent=e.message||"Chưa kiểm tra được pass."}
}
const claimButton=$("#checkMyPass");if(claimButton)claimButton.addEventListener("click",checkMyPass);
async function register(choice){
 const buttons=document.querySelectorAll(".choice");buttons.forEach(b=>b.disabled=true);feedback("Đang ghi nhận lựa chọn…");
 try{
  const id=token();
  if(live){
   const {data,error}=await db.rpc("update_interest_choice",{p_visitor_token:id,p_fulfillment:choice});if(error)throw error;
   localStorage.setItem("bc_my_fulfillment",choice);renderSelection(choice);await refresh();
   feedback(data?.inserted?"Đã ghi nhận! Cảm ơn bạn đã góp một tín hiệu cho Breakfast Club.":data?.updated?"Đã cập nhật cách nhận phần phở của bạn.":"Lựa chọn này đã được ghi nhận rồi.");
  }else{
   const r=rows(),existing=r.find(row=>row.token===id);
   if(!existing)r.push({token:id,fulfillment:choice});else existing.fulfillment=choice;
   localStorage.setItem("bc_preview_signups",JSON.stringify(r));localStorage.setItem("bc_my_fulfillment",choice);
   renderSelection(choice);await refresh();feedback(existing?"Đã cập nhật lựa chọn trong bản xem trước.":"Đã lưu bản xem trước trên thiết bị này. Chưa gửi lên hệ thống chung.");
  }
 }catch(e){feedback(e.message||"Chưa ghi nhận được. Thử lại nhé.",true)}finally{buttons.forEach(b=>b.disabled=false)}
}
document.querySelectorAll(".choice").forEach(b=>b.addEventListener("click",()=>register(b.dataset.fulfillment)));
const priorChoice=localStorage.getItem("bc_my_fulfillment")||getLocalSelection();if(priorChoice)renderSelection(priorChoice);
$("#shareCampaign").addEventListener("click",async()=>{
 const shareData={title:"Breakfast Club — Phở buổi sáng",text:"Tụi mình đang gom 10 người quan tâm ăn phở buổi sáng. Không thu tiền trước, không cần để lại số điện thoại. Tham gia cùng nhé!",url:window.location.href.split("#")[0]};
 const button=$("#shareCampaign"),original=button.innerHTML;
 try{
  if(navigator.share)await navigator.share(shareData);
  else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(shareData.url);button.textContent="Đã sao chép link ✓";setTimeout(()=>button.innerHTML=original,2200);}
  else window.prompt("Sao chép link Breakfast Club:",shareData.url);
 }catch(error){if(error.name!=="AbortError")feedback("Không mở được chia sẻ. Bạn có thể sao chép link trên thanh địa chỉ.",true)}
});

const modal=$("#authModal");
$("#openOps").addEventListener("click",()=>{modal.hidden=false;$("#loginEmail").focus()});
$("#closeAuth").addEventListener("click",()=>modal.hidden=true);
modal.addEventListener("click",e=>{if(e.target===modal)modal.hidden=true});
function showOps(role){
 modal.hidden=true;$("#opsShell").hidden=false;document.querySelector("main").hidden=true;$(".header").hidden=true;$(".footer").hidden=true;
 $("#roleLabel").textContent=role==="admin"?"ADMIN":"RESTAURANT";
 $("#opsSubtitle").textContent=role==="admin"?"Theo dõi nhu cầu, chốt trạng thái và phát mã cho khách.":"Kiểm tra và xác nhận Breakfast Pass một lần.";
 document.querySelectorAll(".admin-only,.stage-panel").forEach(el=>el.hidden=role!=="admin");
 $("#restaurantPanel").hidden=role!=="restaurant"&&role!=="admin";
 refresh().then(()=>{if(role==="admin"){refreshPasses().catch(report);loadOfferForm();loadInterestSignups().catch(report)}}).catch(report);
}
function report(e){console.error(e);alert(e.message||"Có lỗi xảy ra. Vui lòng thử lại.")}
$("#loginForm").addEventListener("submit",async e=>{
 e.preventDefault();$("#loginMessage").textContent="";
 if(!live){$("#loginMessage").textContent="Chưa kết nối Supabase. Xem README để bật khu vực vận hành.";return}
 const button=e.currentTarget.querySelector("button");button.disabled=true;
 try{const {error}=await db.auth.signInWithPassword({email:$("#loginEmail").value.trim(),password:$("#loginPassword").value});if(error)throw error;const {data:role,error:re}=await db.rpc("get_my_role");if(re)throw re;if(!["admin","restaurant"].includes(role)){await db.auth.signOut();throw new Error("Tài khoản chưa được cấp quyền Breakfast Club.")}showOps(role)}
 catch(err){$("#loginMessage").textContent=err.message||"Đăng nhập thất bại."}finally{button.disabled=false}
});
$("#logoutButton").addEventListener("click",async()=>{if(db)await db.auth.signOut();$("#opsShell").hidden=true;document.querySelector("main").hidden=false;$(".header").hidden=false;$(".footer").hidden=false});
$("#backHome").addEventListener("click",()=>$("#logoutButton").click());
document.querySelectorAll("[data-stage]").forEach(b=>b.addEventListener("click",async()=>{try{const {error}=await db.rpc("set_campaign_stage",{p_stage:b.dataset.stage});if(error)throw error;await refresh()}catch(e){report(e)}}));
$("#issuePass").addEventListener("click",async()=>{
 const button=$("#issuePass");button.disabled=true;$("#newPass").hidden=true;
 try{if(!live)throw new Error("Chức năng phát pass chỉ hoạt động khi đã kết nối Supabase.");const {data,error}=await db.rpc("create_breakfast_pass",{p_visitor_token:$("#passVisitor").value});if(error)throw error;
  $("#newPass").innerHTML="<small>MÃ MỚI · GỬI RIÊNG CHO KHÁCH</small><strong></strong><button type='button' id='copyPass'>Sao chép mã</button>";$("#newPass").querySelector("strong").textContent=data;$("#newPass").hidden=false;
  $("#copyPass").addEventListener("click",async()=>{await navigator.clipboard.writeText(data);$("#copyPass").textContent="Đã sao chép ✓"});await refreshPasses();
 }catch(e){report(e)}finally{button.disabled=false}
});
function safe(v){return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]))}
async function loadInterestSignups(){
 const {data,error}=await db.rpc("list_interest_signups");if(error)throw error;
 const select=$("#passVisitor");const rows=Array.isArray(data)?data:[];
 select.innerHTML=rows.map(r=>"<option value=\""+safe(r.visitor_token)+"\">"+safe(r.visitor_token.slice(0,8))+"… · "+(r.fulfillment==="delivery"?"Giao":"Tự lấy")+" · "+new Date(r.created_at).toLocaleString("vi-VN")+"</option>").join("");
 if(!rows.length)select.innerHTML="<option value=\"\">Chưa có lượt đăng ký</option>";
}
async function refreshPasses(){
 if(!live){$("#passList").innerHTML='<p class="empty">Bản xem trước không phát hành mã pass thật.</p>';return}
 const {data,error}=await db.rpc("list_breakfast_passes");if(error)throw error;const list=Array.isArray(data)?data:[];
 if(!list.length){$("#passList").innerHTML='<p class="empty">Chưa có mã nào được phát.</p>';return}
 $("#passList").innerHTML=list.map(p=>{const used=Boolean(p.redeemed_at);return '<div class="pass-row"><div><strong>'+safe(p.code)+'</strong><small>'+(p.fulfillment==="delivery"?"Giao tận nơi":"Tự lấy tại quán")+' · '+new Date(p.created_at).toLocaleString("vi-VN")+'</small></div><span class="pass-status '+(used?"used":"")+'">'+(used?"ĐÃ DÙNG":"CHƯA DÙNG")+'</span></div>'}).join("");
}
$("#refreshPasses").addEventListener("click",()=>refreshPasses().catch(report));

function loadOfferForm(){
 const offer=summary.offer||{};
 $("#offerPrice").value=offer.price_text||"";
 $("#offerPickupWindow").value=offer.pickup_window||"";
 $("#offerDelivery").value=offer.delivery_info||"";
 $("#offerNote").value=offer.public_note||"";
}
$("#campaignOfferForm").addEventListener("submit",async event=>{
 event.preventDefault();const button=event.currentTarget.querySelector("button[type=submit]");const message=$("#offerMessage");
 message.textContent="Đang lưu…";button.disabled=true;
 try{
  if(!live)throw new Error("Chưa kết nối Supabase.");
  const {error}=await db.rpc("save_campaign_offer",{
   p_price_text:$("#offerPrice").value.trim(),p_pickup_window:$("#offerPickupWindow").value.trim(),
   p_delivery_info:$("#offerDelivery").value.trim(),p_public_note:$("#offerNote").value.trim()
  });
  if(error)throw error;
  message.style.color="#4e7c40";message.textContent="Đã lưu. Thông tin đã được công bố trên trang chủ.";
  await refresh();
 }catch(error){message.style.color="#bd5d3a";message.textContent=error.message||"Không lưu được thông tin."}
 finally{button.disabled=false}
});
$("#redeemForm").addEventListener("submit",async e=>{
 e.preventDefault();const out=$("#redeemResult");out.className="redeem-result";out.textContent="Đang kiểm tra…";
 try{if(!live)throw new Error("Chưa kết nối hệ thống xác thực.");const {data,error}=await db.rpc("redeem_breakfast_pass",{p_code:$("#redeemCode").value.trim().toUpperCase()});if(error)throw error;out.classList.add(data.ok?"ok":"error");out.textContent=data.ok?"✓ MÃ HỢP LỆ — "+(data.fulfillment==="delivery"?"Giao tận nơi":"Khách tự lấy tại quán")+". Mã đã được đánh dấu sử dụng.":"MÃ KHÔNG DÙNG ĐƯỢC — "+(data.message||"Mã đã được sử dụng.")}catch(err){out.classList.add("error");out.textContent=err.message||"Không kiểm tra được mã."}$("#redeemCode").value="";
});
$("#opsShell").hidden=true;
(async()=>{
 if(live){
  try{await syncPreviewSignups()}
  catch(e){console.warn("Breakfast Club: preview signup sync pending",e);feedback("Một số lượt quan tâm cũ chưa đồng bộ được. Hệ thống sẽ thử lại khi tải trang.",true)}
 }
 await refresh();
})().catch(e=>{console.error(e);if(live)feedback("Không tải được dữ liệu. Kiểm tra cấu hình Supabase.",true)});
renderSelection(localStorage.getItem("bc_my_fulfillment")||getLocalSelection());
window.setInterval(()=>{if(document.visibilityState==="visible")refresh().catch(console.warn)},30000);
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")refresh().catch(console.warn)});
})();