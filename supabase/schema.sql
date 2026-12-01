-- Breakfast Club: privacy-first backend. Run in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.campaign_settings (
 id integer primary key check (id=1),
 stage text not null default 'collecting' check (stage in ('collecting','negotiating','confirmed','paused')),
 updated_at timestamptz not null default now()
);
insert into public.campaign_settings(id,stage) values(1,'collecting') on conflict(id) do nothing;

create table if not exists public.interest_signups (
 visitor_token uuid primary key,
 fulfillment text not null check (fulfillment in ('pickup','delivery')),
 created_at timestamptz not null default now()
);
create table if not exists public.app_users (
 user_id uuid primary key references auth.users(id) on delete cascade,
 role text not null check (role in ('admin','restaurant'))
);
create table if not exists public.breakfast_passes (
 id uuid primary key default gen_random_uuid(),
 code text not null unique,
 fulfillment text not null check (fulfillment in ('pickup','delivery')),
 created_at timestamptz not null default now(),
 issued_by uuid references auth.users(id),
 redeemed_at timestamptz,
 redeemed_by uuid references auth.users(id)
);
create table if not exists public.campaign_offer (
 id integer primary key check (id=1),
 price_text text not null default '',
 pickup_window text not null default '',
 delivery_info text not null default '',
 public_note text not null default '',
 updated_at timestamptz not null default now()
);
insert into public.campaign_offer(id) values(1) on conflict(id) do nothing;

alter table public.campaign_settings enable row level security;
alter table public.interest_signups enable row level security;
alter table public.app_users enable row level security;
alter table public.breakfast_passes enable row level security;
alter table public.campaign_offer enable row level security;
revoke all on public.campaign_settings,public.interest_signups,public.app_users,public.breakfast_passes,public.campaign_offer from anon,authenticated;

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

create or replace function public.register_interest(p_visitor_token uuid,p_fulfillment text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_inserted integer:=0;
begin
 if p_visitor_token is null then raise exception 'Thiếu mã phiên đăng ký.'; end if;
 if p_fulfillment not in ('pickup','delivery') then raise exception 'Lựa chọn nhận hàng không hợp lệ.'; end if;
 insert into public.interest_signups(visitor_token,fulfillment) values(p_visitor_token,p_fulfillment) on conflict(visitor_token) do nothing;
 get diagnostics v_inserted=row_count;
 return jsonb_build_object('inserted',v_inserted=1,'total',(select count(*) from public.interest_signups));
end;
$$;

create or replace function public.update_interest_choice(p_visitor_token uuid,p_fulfillment text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_inserted integer:=0; v_updated integer:=0;
begin
 if p_visitor_token is null then raise exception 'Thiếu mã phiên đăng ký.'; end if;
 if p_fulfillment not in ('pickup','delivery') then raise exception 'Lựa chọn nhận hàng không hợp lệ.'; end if;
 insert into public.interest_signups(visitor_token,fulfillment) values(p_visitor_token,p_fulfillment)
 on conflict(visitor_token) do nothing;
 get diagnostics v_inserted=row_count;
 if v_inserted=1 then return jsonb_build_object('inserted',true,'updated',false); end if;
 update public.interest_signups set fulfillment=p_fulfillment
 where visitor_token=p_visitor_token and fulfillment is distinct from p_fulfillment;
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
 if length(coalesce(p_price_text,''))>80 or length(coalesce(p_pickup_window,''))>120
   or length(coalesce(p_delivery_info,''))>160 or length(coalesce(p_public_note,''))>300 then
   raise exception 'Một trong các nội dung vượt quá độ dài cho phép.';
 end if;
 if coalesce(trim(p_price_text),'')='' and coalesce(trim(p_pickup_window),'')=''
   and coalesce(trim(p_delivery_info),'')='' and coalesce(trim(p_public_note),'')='' then
   raise exception 'Nhập ít nhất một thông tin đã được quán xác nhận.';
 end if;
 insert into public.campaign_offer(id,price_text,pickup_window,delivery_info,public_note,updated_at)
 values(1,coalesce(trim(p_price_text),''),coalesce(trim(p_pickup_window),''),coalesce(trim(p_delivery_info),''),coalesce(trim(p_public_note),''),now())
 on conflict(id) do update set price_text=excluded.price_text,pickup_window=excluded.pickup_window,
 delivery_info=excluded.delivery_info,public_note=excluded.public_note,updated_at=now();
 return jsonb_build_object('saved',true);
end;
$$;

create or replace function public.get_my_role()
returns text language sql stable security definer set search_path=public as $$
 select role from public.app_users where user_id=auth.uid();
$$;

create or replace function public.set_campaign_stage(p_stage text)
returns text language plpgsql security definer set search_path=public as $$
declare v_role text; v_current text; v_total bigint;
begin
 select role into v_role from public.app_users where user_id=auth.uid();
 if v_role is distinct from 'admin' then raise exception 'Chỉ quản trị viên mới được đổi trạng thái.'; end if;
 if p_stage not in ('collecting','negotiating','confirmed','paused') then raise exception 'Trạng thái không hợp lệ.'; end if;
 select stage into v_current from public.campaign_settings where id=1;
 select count(*) into v_total from public.interest_signups;
 if p_stage='negotiating' and v_total<10 then raise exception 'Cần đủ 10 lượt quan tâm trước khi thương lượng.'; end if;
 if p_stage='confirmed' and v_current<>'negotiating' then raise exception 'Hãy chuyển sang đang thương lượng trước.'; end if;
 update public.campaign_settings set stage=p_stage,updated_at=now() where id=1;
 return p_stage;
end;
$$;

create or replace function public.create_breakfast_pass(p_fulfillment text)
returns text language plpgsql security definer set search_path=public as $$
declare v_role text; v_stage text; v_code text;
begin
 select role into v_role from public.app_users where user_id=auth.uid();
 if v_role is distinct from 'admin' then raise exception 'Chỉ quản trị viên mới được phát pass.'; end if;
 select stage into v_stage from public.campaign_settings where id=1;
 if v_stage<>'confirmed' then raise exception 'Chỉ phát pass sau khi quán đã đồng ý.'; end if;
 if p_fulfillment not in ('pickup','delivery') then raise exception 'Hình thức nhận hàng không hợp lệ.'; end if;
 loop
  v_code:='BC-'||upper(substr(encode(gen_random_bytes(4),'hex'),1,8));
  exit when not exists(select 1 from public.breakfast_passes where code=v_code);
 end loop;
 insert into public.breakfast_passes(code,fulfillment,issued_by) values(v_code,p_fulfillment,auth.uid());
 return v_code;
end;
$$;

create or replace function public.list_breakfast_passes()
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_role text;
begin
 select role into v_role from public.app_users where user_id=auth.uid();
 if v_role is distinct from 'admin' then raise exception 'Không có quyền xem danh sách pass.'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('code',code,'fulfillment',fulfillment,'created_at',created_at,'redeemed_at',redeemed_at) order by created_at desc)
  from (select code,fulfillment,created_at,redeemed_at from public.breakfast_passes order by created_at desc limit 50) recent),'[]'::jsonb);
end;
$$;

create or replace function public.redeem_breakfast_pass(p_code text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_role text; v_pass public.breakfast_passes%rowtype;
begin
 select role into v_role from public.app_users where user_id=auth.uid();
 if v_role is null or v_role not in ('admin','restaurant') then raise exception 'Tài khoản chưa được cấp quyền xác thực pass.'; end if;
 update public.breakfast_passes set redeemed_at=now(),redeemed_by=auth.uid()
  where code=upper(trim(p_code)) and redeemed_at is null returning * into v_pass;
 if found then return jsonb_build_object('ok',true,'code',v_pass.code,'fulfillment',v_pass.fulfillment,'redeemed_at',v_pass.redeemed_at); end if;
 select * into v_pass from public.breakfast_passes where code=upper(trim(p_code));
 if not found then return jsonb_build_object('ok',false,'message','Không tìm thấy mã này.'); end if;
 return jsonb_build_object('ok',false,'message','Mã này đã được sử dụng.');
end;
$$;

revoke all on function public.get_interest_summary() from public;
revoke all on function public.register_interest(uuid,text) from public;
revoke all on function public.get_my_role() from public;
revoke all on function public.set_campaign_stage(text) from public;
revoke all on function public.create_breakfast_pass(text) from public;
revoke all on function public.list_breakfast_passes() from public;
revoke all on function public.redeem_breakfast_pass(text) from public;
grant execute on function public.get_interest_summary() to anon,authenticated;
grant execute on function public.register_interest(uuid,text) to anon,authenticated;
grant execute on function public.get_my_role() to authenticated;
grant execute on function public.set_campaign_stage(text) to authenticated;
grant execute on function public.create_breakfast_pass(text) to authenticated;
grant execute on function public.list_breakfast_passes() to authenticated;
grant execute on function public.redeem_breakfast_pass(text) to authenticated;

-- Create the operator accounts in Authentication > Users, then grant roles here:
-- insert into public.app_users(user_id,role) values ('ADMIN_AUTH_USER_UUID','admin'),('RESTAURANT_AUTH_USER_UUID','restaurant');
revoke all on function public.update_interest_choice(uuid,text) from public;
revoke all on function public.save_campaign_offer(text,text,text,text) from public;
grant execute on function public.update_interest_choice(uuid,text) to anon,authenticated;
grant execute on function public.save_campaign_offer(text,text,text,text) to authenticated;


-- Anonymous one-device-one-vote poll about the 7:30 order cutoff.
create table if not exists public.order_time_poll_votes (
 visitor_token uuid primary key,
 choice text not null check (choice in ('close_order','delivery_by_730')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.order_time_poll_votes enable row level security;
revoke all on public.order_time_poll_votes from anon,authenticated;

create or replace function public.get_order_time_poll()
returns jsonb language sql security definer set search_path=public as $$
 select jsonb_build_object(
  'close_order',(select count(*) from public.order_time_poll_votes where choice='close_order'),
  'delivery_by_730',(select count(*) from public.order_time_poll_votes where choice='delivery_by_730'),
  'total',(select count(*) from public.order_time_poll_votes)
 );
$$;

create or replace function public.cast_order_time_vote(p_visitor_token uuid,p_choice text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_rows integer:=0;
begin
 if p_visitor_token is null then raise exception 'Thiếu mã phiên bình chọn.'; end if;
 if p_choice not in ('close_order','delivery_by_730') then raise exception 'Lựa chọn không hợp lệ.'; end if;
 insert into public.order_time_poll_votes(visitor_token,choice)
 values(p_visitor_token,p_choice)
 on conflict(visitor_token) do update set choice=excluded.choice,updated_at=now()
 where public.order_time_poll_votes.choice is distinct from excluded.choice;
 get diagnostics v_rows=row_count;
 return jsonb_build_object('changed',v_rows>0);
end;
$$;

revoke all on function public.get_order_time_poll() from public;
revoke all on function public.cast_order_time_vote(uuid,text) from public;
grant execute on function public.get_order_time_poll() to anon,authenticated;
grant execute on function public.cast_order_time_vote(uuid,text) to anon,authenticated;


-- Fresh-install v4 additions (same logic as upgrade-v4.sql).
-- Breakfast Club v4. Run once after schema.sql + upgrade-v2.sql + upgrade-v3.sql.
-- Privacy-preserving coarse rate limits. No IP, name, phone, email or address is stored.
alter table public.campaign_settings
  add column if not exists interest_target integer not null default 10
  check (interest_target between 1 and 10000);

create table if not exists public.public_write_events (
  id bigint generated always as identity primary key,
  visitor_token uuid not null,
  action text not null check (action in ('interest','poll')),
  created_at timestamptz not null default now()
);
create index if not exists public_write_events_action_time_idx
  on public.public_write_events(action, created_at desc);
create index if not exists public_write_events_token_action_time_idx
  on public.public_write_events(visitor_token, action, created_at desc);
alter table public.public_write_events enable row level security;
revoke all on public.public_write_events from anon, authenticated;

-- Per browser token: max 8 interest writes/hour and 8 poll writes/hour.
-- Global safety valve: max 80 interest writes/hour and 160 poll writes/hour.
-- Global advisory lock makes the count+insert atomic across concurrent requests.
create or replace function public.consume_public_rate_limit(p_token uuid, p_action text)
returns boolean
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_token_limit integer;
  v_global_limit integer;
  v_token_count integer;
  v_global_count integer;
begin
  if p_token is null or p_action not in ('interest','poll') then return false; end if;
  v_token_limit := 8;
  v_global_limit := case when p_action='interest' then 80 else 160 end;
  perform pg_advisory_xact_lock(hashtext('breakfast-club-rate-'||p_action));
  delete from public.public_write_events where created_at < now()-interval '7 days';
  select count(*) into v_token_count from public.public_write_events
   where visitor_token=p_token and action=p_action and created_at > now()-interval '1 hour';
  select count(*) into v_global_count from public.public_write_events
   where action=p_action and created_at > now()-interval '1 hour';
  if v_token_count >= v_token_limit or v_global_count >= v_global_limit then return false; end if;
  insert into public.public_write_events(visitor_token,action) values(p_token,p_action);
  return true;
end;
$$;
revoke all on function public.consume_public_rate_limit(uuid,text) from public,anon,authenticated;

-- Interest writes consume a rate-limit event only when they actually add/change a choice.
create or replace function public.register_interest(p_visitor_token uuid,p_fulfillment text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_inserted integer:=0;
begin
 if p_visitor_token is null then raise exception 'Thiếu mã phiên đăng ký.'; end if;
 if p_fulfillment not in ('pickup','delivery') then raise exception 'Lựa chọn nhận hàng không hợp lệ.'; end if;
 if exists(select 1 from public.interest_signups where visitor_token=p_visitor_token) then
   return jsonb_build_object('inserted',false,'total',(select count(*) from public.interest_signups));
 end if;
 if not public.consume_public_rate_limit(p_visitor_token,'interest') then
   raise exception 'Hệ thống đang giới hạn lượt gửi để chống spam. Vui lòng thử lại sau.';
 end if;
 insert into public.interest_signups(visitor_token,fulfillment) values(p_visitor_token,p_fulfillment)
 on conflict(visitor_token) do nothing;
 get diagnostics v_inserted=row_count;
 return jsonb_build_object('inserted',v_inserted=1,'total',(select count(*) from public.interest_signups));
end;
$$;

create or replace function public.update_interest_choice(p_visitor_token uuid,p_fulfillment text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_inserted integer:=0; v_updated integer:=0; v_old text;
begin
 if p_visitor_token is null then raise exception 'Thiếu mã phiên đăng ký.'; end if;
 if p_fulfillment not in ('pickup','delivery') then raise exception 'Lựa chọn nhận hàng không hợp lệ.'; end if;
 select fulfillment into v_old from public.interest_signups where visitor_token=p_visitor_token;
 if not found then
   if not public.consume_public_rate_limit(p_visitor_token,'interest') then
     raise exception 'Hệ thống đang giới hạn lượt gửi để chống spam. Vui lòng thử lại sau.';
   end if;
   insert into public.interest_signups(visitor_token,fulfillment) values(p_visitor_token,p_fulfillment)
   on conflict(visitor_token) do nothing;
   get diagnostics v_inserted=row_count;
   return jsonb_build_object('inserted',v_inserted=1,'updated',false);
 end if;
 if v_old is distinct from p_fulfillment then
   if not public.consume_public_rate_limit(p_visitor_token,'interest') then
     raise exception 'Bạn đã đổi lựa chọn quá nhiều lần. Vui lòng thử lại sau.';
   end if;
   update public.interest_signups set fulfillment=p_fulfillment
    where visitor_token=p_visitor_token and fulfillment is distinct from p_fulfillment;
   get diagnostics v_updated=row_count;
 end if;
 return jsonb_build_object('inserted',false,'updated',v_updated=1);
end;
$$;

create or replace function public.cast_order_time_vote(p_visitor_token uuid,p_choice text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_rows integer:=0; v_old text;
begin
 if p_visitor_token is null then raise exception 'Thiếu mã phiên bình chọn.'; end if;
 if p_choice not in ('close_order','delivery_by_730') then raise exception 'Lựa chọn không hợp lệ.'; end if;
 select choice into v_old from public.order_time_poll_votes where visitor_token=p_visitor_token;
 if v_old is distinct from p_choice then
   if not public.consume_public_rate_limit(p_visitor_token,'poll') then
     raise exception 'Bạn đã bình chọn hoặc đổi phiếu quá nhiều lần. Vui lòng thử lại sau.';
   end if;
   insert into public.order_time_poll_votes(visitor_token,choice) values(p_visitor_token,p_choice)
   on conflict(visitor_token) do update set choice=excluded.choice,updated_at=now()
    where public.order_time_poll_votes.choice is distinct from excluded.choice;
   get diagnostics v_rows=row_count;
 end if;
 return jsonb_build_object('changed',v_rows>0);
end;
$$;

create or replace function public.get_interest_summary()
returns jsonb language sql security definer set search_path=public as $$
 select jsonb_build_object(
  'total',(select count(*) from public.interest_signups),
  'pickup',(select count(*) from public.interest_signups where fulfillment='pickup'),
  'delivery',(select count(*) from public.interest_signups where fulfillment='delivery'),
  'target',(select interest_target from public.campaign_settings where id=1),
  'stage',(select stage from public.campaign_settings where id=1),
  'offer',case when (select stage from public.campaign_settings where id=1)='confirmed'
   then (select jsonb_build_object('price_text',price_text,'pickup_window',pickup_window,'delivery_info',delivery_info,'public_note',public_note) from public.campaign_offer where id=1)
   else null end
 );
$$;

create or replace function public.set_campaign_stage(p_stage text)
returns text language plpgsql security definer set search_path=public as $$
declare v_role text; v_current text; v_total bigint; v_target integer;
begin
 select role into v_role from public.app_users where user_id=auth.uid();
 if v_role is distinct from 'admin' then raise exception 'Chỉ quản trị viên mới được đổi trạng thái.'; end if;
 if p_stage not in ('collecting','negotiating','confirmed','paused') then raise exception 'Trạng thái không hợp lệ.'; end if;
 select stage,interest_target into v_current,v_target from public.campaign_settings where id=1;
 select count(*) into v_total from public.interest_signups;
 if p_stage='negotiating' and v_total<v_target then
   raise exception 'Cần đủ % lượt quan tâm trước khi thương lượng.',v_target;
 end if;
 if p_stage='confirmed' and v_current<>'negotiating' then raise exception 'Hãy chuyển sang đang thương lượng trước.'; end if;
 update public.campaign_settings set stage=p_stage,updated_at=now() where id=1;
 return p_stage;
end;
$$;

-- Anonymous self-claim: the unguessable browser UUID is the bearer capability.
-- Admin issues a pass for a specific existing signup; the customer retrieves it
-- from the same browser after the campaign is confirmed.
alter table public.breakfast_passes
  add column if not exists visitor_token uuid references public.interest_signups(visitor_token);
create unique index if not exists breakfast_passes_one_per_visitor_idx
  on public.breakfast_passes(visitor_token) where visitor_token is not null;

create or replace function public.list_interest_signups()
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_role text;
begin
 select role into v_role from public.app_users where user_id=auth.uid();
 if v_role is distinct from 'admin' then raise exception 'Chỉ quản trị viên mới được xem danh sách đăng ký.'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object(
   'visitor_token',visitor_token,'fulfillment',fulfillment,'created_at',created_at
 ) order by created_at desc) from public.interest_signups),'[]'::jsonb);
end;
$$;

create or replace function public.create_breakfast_pass(p_visitor_token uuid)
returns text language plpgsql security definer set search_path=public as $$
declare v_role text; v_stage text; v_fulfillment text; v_code text;
begin
 select role into v_role from public.app_users where user_id=auth.uid();
 if v_role is distinct from 'admin' then raise exception 'Chỉ quản trị viên mới được phát pass.'; end if;
 select stage into v_stage from public.campaign_settings where id=1;
 if v_stage<>'confirmed' then raise exception 'Chỉ phát pass sau khi quán đã đồng ý.'; end if;
 select fulfillment into v_fulfillment from public.interest_signups where visitor_token=p_visitor_token;
 if not found then raise exception 'Không tìm thấy lượt đăng ký.'; end if;
 select code into v_code from public.breakfast_passes where visitor_token=p_visitor_token;
 if found then return v_code; end if;
 loop
  v_code:='BC-'||upper(substr(encode(gen_random_bytes(4),'hex'),1,8));
  exit when not exists(select 1 from public.breakfast_passes where code=v_code);
 end loop;
 insert into public.breakfast_passes(code,fulfillment,issued_by,visitor_token)
 values(v_code,v_fulfillment,auth.uid(),p_visitor_token);
 return v_code;
end;
$$;

create or replace function public.get_my_breakfast_pass(p_visitor_token uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_stage text; v_pass public.breakfast_passes%rowtype;
begin
 if p_visitor_token is null then raise exception 'Thiếu mã trình duyệt.'; end if;
 select stage into v_stage from public.campaign_settings where id=1;
 if v_stage<>'confirmed' then return null; end if;
 select * into v_pass from public.breakfast_passes where visitor_token=p_visitor_token;
 if not found then return null; end if;
 return jsonb_build_object('code',v_pass.code,'fulfillment',v_pass.fulfillment,
   'created_at',v_pass.created_at,'redeemed_at',v_pass.redeemed_at);
end;
$$;

-- Retire the old unbound pass-creation signature; keep data and function object intact.
revoke all on function public.create_breakfast_pass(text) from public,anon,authenticated;
revoke all on function public.create_breakfast_pass(uuid) from public;
revoke all on function public.get_my_breakfast_pass(uuid) from public;
revoke all on function public.list_interest_signups() from public;
grant execute on function public.create_breakfast_pass(uuid) to authenticated;
grant execute on function public.get_my_breakfast_pass(uuid) to anon,authenticated;
grant execute on function public.list_interest_signups() to authenticated;
grant execute on function public.get_interest_summary() to anon,authenticated;
grant execute on function public.register_interest(uuid,text) to anon,authenticated;
grant execute on function public.update_interest_choice(uuid,text) to anon,authenticated;
grant execute on function public.cast_order_time_vote(uuid,text) to anon,authenticated;
grant execute on function public.set_campaign_stage(text) to authenticated;

-- Configure the campaign threshold without changing existing signup rows:
-- update public.campaign_settings set interest_target = 10 where id = 1;
