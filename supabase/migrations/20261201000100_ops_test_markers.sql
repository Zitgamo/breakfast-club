-- Breakfast Club v5: durable test markers and aggregate isolation.
-- Additive only: existing customer rows remain real (is_test=false).

begin;

alter table public.interest_signups
  add column if not exists is_test boolean not null default false;

alter table public.order_time_poll_votes
  add column if not exists is_test boolean not null default false;

create or replace function public.get_interest_summary()
returns jsonb
language sql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
 select jsonb_build_object(
  'total',(select count(*) from public.interest_signups where is_test=false),
  'pickup',(select count(*) from public.interest_signups where is_test=false and fulfillment='pickup'),
  'delivery',(select count(*) from public.interest_signups where is_test=false and fulfillment='delivery'),
  'target',(select interest_target from public.campaign_settings where id=1),
  'stage',(select stage from public.campaign_settings where id=1),
  'offer',case when (select stage from public.campaign_settings where id=1)='confirmed'
   then (select jsonb_build_object('price_text',price_text,'pickup_window',pickup_window,'delivery_info',delivery_info,'public_note',public_note) from public.campaign_offer where id=1)
   else null end
 );
$$;

create or replace function public.get_order_time_poll()
returns jsonb
language sql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
 select jsonb_build_object(
  'close_order',(select count(*) from public.order_time_poll_votes where is_test=false and choice='close_order'),
  'delivery_by_730',(select count(*) from public.order_time_poll_votes where is_test=false and choice='delivery_by_730'),
  'total',(select count(*) from public.order_time_poll_votes where is_test=false)
 );
$$;

create or replace function public.list_interest_signups()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare v_role text;
begin
 select role into v_role from public.app_users where user_id=auth.uid();
 if v_role is distinct from 'admin' then raise exception 'Chỉ quản trị viên mới được xem danh sách đăng ký.'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object(
   'visitor_token',visitor_token,'fulfillment',fulfillment,'created_at',created_at
 ) order by created_at desc) from public.interest_signups where is_test=false),'[]'::jsonb);
end;
$$;

create or replace function public.register_interest(p_visitor_token uuid,p_fulfillment text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare v_inserted integer:=0;
begin
 if p_visitor_token is null then raise exception 'Thiếu mã phiên đăng ký.'; end if;
 if p_fulfillment not in ('pickup','delivery') then raise exception 'Lựa chọn nhận hàng không hợp lệ.'; end if;
 if exists(select 1 from public.interest_signups where visitor_token=p_visitor_token) then
   return jsonb_build_object('inserted',false,'total',(select count(*) from public.interest_signups where is_test=false));
 end if;
 if not public.consume_public_rate_limit(p_visitor_token,'interest') then
   raise exception 'Hệ thống đang giới hạn lượt gửi để chống spam. Vui lòng thử lại sau.';
 end if;
 insert into public.interest_signups(visitor_token,fulfillment) values(p_visitor_token,p_fulfillment)
 on conflict(visitor_token) do nothing;
 get diagnostics v_inserted=row_count;
 return jsonb_build_object('inserted',v_inserted=1,'total',(select count(*) from public.interest_signups where is_test=false));
end;
$$;

create or replace function public.set_campaign_stage(p_stage text)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare v_role text; v_current text; v_total bigint; v_target integer;
begin
 select role into v_role from public.app_users where user_id=auth.uid();
 if v_role is distinct from 'admin' then raise exception 'Chỉ quản trị viên mới được đổi trạng thái.'; end if;
 if p_stage not in ('collecting','negotiating','confirmed','paused') then raise exception 'Trạng thái không hợp lệ.'; end if;
 select stage,interest_target into v_current,v_target from public.campaign_settings where id=1;
 select count(*) into v_total from public.interest_signups where is_test=false;
 if p_stage='negotiating' and v_total<v_target then
   raise exception 'Cần đủ % lượt quan tâm trước khi thương lượng.',v_target;
 end if;
 if p_stage='confirmed' and v_current<>'negotiating' then raise exception 'Hãy chuyển sang đang thương lượng trước.'; end if;
 update public.campaign_settings set stage=p_stage,updated_at=now() where id=1;
 return p_stage;
end;
$$;

-- Explicitly pin SECURITY DEFINER function search paths. Keep extensions available
-- for gen_random_bytes(), and put pg_temp last to prevent temporary-object shadowing.
alter function public.cast_order_time_vote(uuid,text) set search_path = pg_catalog, public, extensions, pg_temp;
alter function public.consume_public_rate_limit(uuid,text) set search_path = pg_catalog, public, extensions, pg_temp;
alter function public.create_breakfast_pass(text) set search_path = pg_catalog, public, extensions, pg_temp;
alter function public.create_breakfast_pass(uuid) set search_path = pg_catalog, public, extensions, pg_temp;
alter function public.get_my_breakfast_pass(uuid) set search_path = pg_catalog, public, extensions, pg_temp;
alter function public.get_my_role() set search_path = pg_catalog, public, extensions, pg_temp;
alter function public.list_breakfast_passes() set search_path = pg_catalog, public, extensions, pg_temp;
alter function public.redeem_breakfast_pass(text) set search_path = pg_catalog, public, extensions, pg_temp;
alter function public.save_campaign_offer(text,text,text,text) set search_path = pg_catalog, public, extensions, pg_temp;
alter function public.update_interest_choice(uuid,text) set search_path = pg_catalog, public, extensions, pg_temp;

commit;
