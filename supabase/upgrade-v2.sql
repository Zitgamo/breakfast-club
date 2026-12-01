-- Breakfast Club v2 migration: run once in Supabase SQL Editor on an existing project.
create table if not exists public.campaign_offer (
 id integer primary key check(id=1), price_text text not null default '',
 pickup_window text not null default '', delivery_info text not null default '',
 public_note text not null default '', updated_at timestamptz not null default now()
);
insert into public.campaign_offer(id) values(1) on conflict(id) do nothing;
alter table public.campaign_offer enable row level security;
revoke all on public.campaign_offer from anon,authenticated;

create or replace function public.get_interest_summary()
returns jsonb language sql security definer set search_path=public as $$
 select jsonb_build_object(
  'total',(select count(*) from public.interest_signups),
  'pickup',(select count(*) from public.interest_signups where fulfillment='pickup'),
  'delivery',(select count(*) from public.interest_signups where fulfillment='delivery'),
  'stage',(select stage from public.campaign_settings where id=1),
  'offer',case when (select stage from public.campaign_settings where id=1)='confirmed'
   then (select jsonb_build_object('price_text',price_text,'pickup_window',pickup_window,'delivery_info',delivery_info,'public_note',public_note) from public.campaign_offer where id=1)
   else null end
 );
$$;

create or replace function public.update_interest_choice(p_visitor_token uuid,p_fulfillment text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_inserted integer:=0; v_updated integer:=0;
begin
 if p_visitor_token is null then raise exception 'Thiếu mã phiên đăng ký.'; end if;
 if p_fulfillment not in ('pickup','delivery') then raise exception 'Lựa chọn nhận hàng không hợp lệ.'; end if;
 insert into public.interest_signups(visitor_token,fulfillment) values(p_visitor_token,p_fulfillment) on conflict(visitor_token) do nothing;
 get diagnostics v_inserted=row_count;
 if v_inserted=1 then return jsonb_build_object('inserted',true,'updated',false); end if;
 update public.interest_signups set fulfillment=p_fulfillment where visitor_token=p_visitor_token and fulfillment is distinct from p_fulfillment;
 get diagnostics v_updated=row_count;
 return jsonb_build_object('inserted',false,'updated',v_updated=1);
end;
$$;

create or replace function public.save_campaign_offer(p_price_text text,p_pickup_window text,p_delivery_info text,p_public_note text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_role text; v_stage text;
begin
 select role into v_role from public.app_users where user_id=auth.uid();
 if v_role is distinct from 'admin' then raise exception 'Chỉ quản trị viên mới được công bố điều kiện.'; end if;
 select stage into v_stage from public.campaign_settings where id=1;
 if v_stage<>'confirmed' then raise exception 'Chỉ công bố sau khi quán đã đồng ý.'; end if;
 if length(coalesce(p_price_text,''))>80 or length(coalesce(p_pickup_window,''))>120 or length(coalesce(p_delivery_info,''))>160 or length(coalesce(p_public_note,''))>300 then
  raise exception 'Một trong các nội dung vượt quá độ dài cho phép.';
 end if;
 if coalesce(trim(p_price_text),'')='' and coalesce(trim(p_pickup_window),'')='' and coalesce(trim(p_delivery_info),'')='' and coalesce(trim(p_public_note),'')='' then
  raise exception 'Nhập ít nhất một thông tin đã được quán xác nhận.';
 end if;
 insert into public.campaign_offer(id,price_text,pickup_window,delivery_info,public_note,updated_at)
 values(1,coalesce(trim(p_price_text),''),coalesce(trim(p_pickup_window),''),coalesce(trim(p_delivery_info),''),coalesce(trim(p_public_note),''),now())
 on conflict(id) do update set price_text=excluded.price_text,pickup_window=excluded.pickup_window,delivery_info=excluded.delivery_info,public_note=excluded.public_note,updated_at=now();
 return jsonb_build_object('saved',true);
end;
$$;

revoke all on function public.update_interest_choice(uuid,text) from public;
revoke all on function public.save_campaign_offer(text,text,text,text) from public;
grant execute on function public.update_interest_choice(uuid,text) to anon,authenticated;
grant execute on function public.save_campaign_offer(text,text,text,text) to authenticated;