(() => {
"use strict";
const $ = s => document.querySelector(s);
const config = window.BREAKFAST_CONFIG || {};
const live = Boolean(config.supabaseUrl && config.supabaseAnonKey && window.supabase);
const db = live ? window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey) : null;
const target = 10;
let summary = {total:0,pickup:0,delivery:0,stage:"collecting"};
const stages = {collecting:"ĐANG GOM QUAN TÂM",negotiating:"ĐANG THƯƠNG LƯỢNG",confirmed:"QUÁN ĐÃ ĐỒNG Ý",paused:"TẠM DỪNG"};
if (!live) $("#previewStrip").hidden = false;

function token(){
 const key="bc_visitor_token"; let value=localStorage.getItem(key);
 if(!value){value=crypto.randomUUID?crypto.randomUUID():"xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==="x"?r:(r&3|8)).toString(16)});localStorage.setItem(key,value);}
 return value;
}
function rows(){try{return JSON.parse(localStorage.getItem("bc_preview_signups")||"[]")}catch{return[]}}
function render(){
 const total=Number(summary.total||0);
 $("#totalCount").textContent=total;
 $("#progressValue").style.width=Math.min(100,total/target*100)+"%";
 $("#stageLabel").textContent=stages[summary.stage]||stages.collecting;
 $("#progressMessage").textContent=total>=target?"Đã đủ tín hiệu để bắt đầu thương lượng với quán. Chưa phải đơn hàng.":"Còn "+(target-total)+" lượt quan tâm nữa để đủ mốc bắt đầu thương lượng với quán.";
 $("#opsTotal").textContent=total;$("#opsPickup").textContent=summary.pickup||0;$("#opsDelivery").textContent=summary.delivery||0;$("#opsStage").textContent=stages[summary.stage]||stages.collecting;
 document.querySelectorAll("[data-stage]").forEach(b=>b.classList.toggle("active",b.dataset.stage===summary.stage));
}
async function refresh(){
 if(!live){const r=rows();summary={total:r.length,pickup:r.filter(x=>x.fulfillment==="pickup").length,delivery:r.filter(x=>x.fulfillment==="delivery").length,stage:localStorage.getItem("bc_preview_stage")||"collecting"};render();return;}
 const {data,error}=await db.rpc("get_interest_summary");if(error)throw error;summary=data||summary;render();
}
function feedback(message,error=false){$("#joinFeedback").textContent=message;$("#joinFeedback").style.color=error?"#bd5d3a":""}
async function register(choice){
 const buttons=document.querySelectorAll(".choice");buttons.forEach(b=>b.disabled=true);feedback("Đang ghi nhận lựa chọn…");
 try{
  const id=token();
  if(live){const {data,error}=await db.rpc("register_interest",{p_visitor_token:id,p_fulfillment:choice});if(error)throw error;await refresh();feedback(data?.inserted?"Đã ghi nhận! Cảm ơn bạn đã góp một tín hiệu cho Breakfast Club.":"Thiết bị này đã đăng ký rồi. Cảm ơn bạn nhé!");}
  else{const r=rows();if(!r.some(x=>x.token===id)){r.push({token:id,fulfillment:choice});localStorage.setItem("bc_preview_signups",JSON.stringify(r));feedback("Đã lưu bản xem trước trên thiết bị này. Chưa gửi lên hệ thống chung.");}else feedback("Thiết bị này đã đăng ký trong bản xem trước rồi.");await refresh();}
 }catch(e){feedback(e.message||"Chưa ghi nhận được. Thử lại nhé.",true)}finally{buttons.forEach(b=>b.disabled=false)}
}
document.querySelectorAll(".choice").forEach(b=>b.addEventListener("click",()=>register(b.dataset.fulfillment)));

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
 refresh().catch(report);if(role==="admin")refreshPasses().catch(report);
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
 try{if(!live)throw new Error("Chức năng phát pass chỉ hoạt động khi đã kết nối Supabase.");const {data,error}=await db.rpc("create_breakfast_pass",{p_fulfillment:$("#passFulfillment").value});if(error)throw error;
  $("#newPass").innerHTML="<small>MÃ MỚI · GỬI RIÊNG CHO KHÁCH</small><strong></strong><button type='button' id='copyPass'>Sao chép mã</button>";$("#newPass").querySelector("strong").textContent=data;$("#newPass").hidden=false;
  $("#copyPass").addEventListener("click",async()=>{await navigator.clipboard.writeText(data);$("#copyPass").textContent="Đã sao chép ✓"});await refreshPasses();
 }catch(e){report(e)}finally{button.disabled=false}
});
function safe(v){return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]))}
async function refreshPasses(){
 if(!live){$("#passList").innerHTML='<p class="empty">Bản xem trước không phát hành mã pass thật.</p>';return}
 const {data,error}=await db.rpc("list_breakfast_passes");if(error)throw error;const list=Array.isArray(data)?data:[];
 if(!list.length){$("#passList").innerHTML='<p class="empty">Chưa có mã nào được phát.</p>';return}
 $("#passList").innerHTML=list.map(p=>{const used=Boolean(p.redeemed_at);return '<div class="pass-row"><div><strong>'+safe(p.code)+'</strong><small>'+(p.fulfillment==="delivery"?"Giao tận nơi":"Tự lấy tại quán")+' · '+new Date(p.created_at).toLocaleString("vi-VN")+'</small></div><span class="pass-status '+(used?"used":"")+'">'+(used?"ĐÃ DÙNG":"CHƯA DÙNG")+'</span></div>'}).join("");
}
$("#refreshPasses").addEventListener("click",()=>refreshPasses().catch(report));
$("#redeemForm").addEventListener("submit",async e=>{
 e.preventDefault();const out=$("#redeemResult");out.className="redeem-result";out.textContent="Đang kiểm tra…";
 try{if(!live)throw new Error("Chưa kết nối hệ thống xác thực.");const {data,error}=await db.rpc("redeem_breakfast_pass",{p_code:$("#redeemCode").value.trim().toUpperCase()});if(error)throw error;out.classList.add(data.ok?"ok":"error");out.textContent=data.ok?"✓ MÃ HỢP LỆ — "+(data.fulfillment==="delivery"?"Giao tận nơi":"Khách tự lấy tại quán")+". Mã đã được đánh dấu sử dụng.":"MÃ KHÔNG DÙNG ĐƯỢC — "+(data.message||"Mã đã được sử dụng.")}catch(err){out.classList.add("error");out.textContent=err.message||"Không kiểm tra được mã."}$("#redeemCode").value="";
});
$("#opsShell").hidden=true;refresh().catch(e=>{console.error(e);if(live)feedback("Không tải được dữ liệu. Kiểm tra cấu hình Supabase.",true)});
})();