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
