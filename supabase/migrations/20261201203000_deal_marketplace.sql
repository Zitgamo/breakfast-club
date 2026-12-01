-- Breakfast Club v7: anonymous community deal marketplace.
-- The platform connects demand creators, deal stewards, and merchant-originated offers.
-- It does not process orders, payments, inventory, delivery, or customer-supplier transactions.

begin;

alter table public.public_write_events
  drop constraint if exists public_write_events_action_check;
alter table public.public_write_events
  add constraint public_write_events_action_check
  check (action in ('interest','poll','deal_create','deal_join'));

create or replace function public.consume_public_rate_limit(p_token uuid, p_action text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  v_token_limit integer;
  v_global_limit integer;
  v_token_count integer;
  v_global_count integer;
begin
  if p_token is null or p_action not in ('interest','poll','deal_create','deal_join') then
    return false;
  end if;

  v_token_limit := case when p_action='deal_join' then 100 else 8 end;
  v_global_limit := case
    when p_action='interest' then 80
    when p_action='poll' then 160
    when p_action='deal_create' then 40
    else 1500
  end;

  perform pg_advisory_xact_lock(hashtext('breakfast-club-rate-'||p_action));
  delete from public.public_write_events where created_at < now()-interval '7 days';

  select count(*) into v_token_count
  from public.public_write_events
  where visitor_token=p_token and action=p_action and created_at > now()-interval '1 hour';

  select count(*) into v_global_count
  from public.public_write_events
  where action=p_action and created_at > now()-interval '1 hour';

  if v_token_count >= v_token_limit or v_global_count >= v_global_limit then
    return false;
  end if;

  insert into public.public_write_events(visitor_token,action) values(p_token,p_action);
  return true;
end;
$$;

create table if not exists public.deal_listings (
  id uuid primary key default gen_random_uuid(),
  creator_token uuid not null,
  origin text not null check (origin in ('community','merchant')),
  title text not null check (char_length(btrim(title)) between 4 and 100),
  category text not null check (char_length(btrim(category)) between 2 and 40),
  area_label text not null check (char_length(btrim(area_label)) between 2 and 100),
  description text not null default '' check (char_length(description) <= 600),
  target_people integer not null default 10 check (target_people between 2 and 10000),
  target_price text not null default '' check (char_length(target_price) <= 80),
  merchant_name text not null default '' check (char_length(merchant_name) <= 100),
  offer_price text not null default '' check (char_length(offer_price) <= 80),
  available_quantity integer check (available_quantity is null or available_quantity between 1 and 1000000),
  expires_on date,
  status text not null default 'gathering'
    check (status in ('gathering','negotiating','connected','paused','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists deal_listings_status_created_idx
  on public.deal_listings(status, created_at desc);
create index if not exists deal_listings_origin_category_idx
  on public.deal_listings(origin, category);
create index if not exists deal_listings_area_idx
  on public.deal_listings(area_label);

create table if not exists public.deal_members (
  deal_id uuid not null references public.deal_listings(id) on delete cascade,
  visitor_token uuid not null,
  created_at timestamptz not null default now(),
  primary key (deal_id, visitor_token)
);
create index if not exists deal_members_visitor_idx
  on public.deal_members(visitor_token, created_at desc);

alter table public.deal_listings enable row level security;
alter table public.deal_members enable row level security;
revoke all on public.deal_listings from anon, authenticated;
revoke all on public.deal_members from anon, authenticated;

create or replace function public.get_deal_board(
  p_origin text default 'all',
  p_category text default 'all',
  p_search text default '',
  p_visitor_token uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  v_deals jsonb;
  v_total integer;
  v_active integer;
  v_my_joined uuid[];
begin
  if p_origin not in ('all','community','merchant') then
    raise exception 'Bộ lọc nguồn deal không hợp lệ.';
  end if;

  if p_visitor_token is not null then
    select coalesce(array_agg(deal_id), '{}'::uuid[])
    into v_my_joined
    from public.deal_members
    where visitor_token=p_visitor_token;
  else
    v_my_joined := '{}'::uuid[];
  end if;

  select count(*) into v_total
  from public.deal_listings d
  where d.status <> 'closed'
    and (p_origin='all' or d.origin=p_origin)
    and (coalesce(p_category,'all')='all' or d.category=p_category)
    and (
      nullif(btrim(coalesce(p_search,'')),'') is null
      or concat_ws(' ',d.title,d.category,d.area_label,d.description,d.merchant_name) ilike '%'||btrim(p_search)||'%'
    );

  select count(*) into v_active
  from public.deal_listings d
  where d.status in ('gathering','negotiating')
    and (p_origin='all' or d.origin=p_origin)
    and (coalesce(p_category,'all')='all' or d.category=p_category)
    and (
      nullif(btrim(coalesce(p_search,'')),'') is null
      or concat_ws(' ',d.title,d.category,d.area_label,d.description,d.merchant_name) ilike '%'||btrim(p_search)||'%'
    );

  select coalesce(jsonb_agg(item order by created_at desc), '[]'::jsonb)
  into v_deals
  from (
    select
      jsonb_build_object(
        'id',d.id,
        'origin',d.origin,
        'title',d.title,
        'category',d.category,
        'area_label',d.area_label,
        'description',d.description,
        'target_people',d.target_people,
        'target_price',d.target_price,
        'merchant_name',d.merchant_name,
        'offer_price',d.offer_price,
        'available_quantity',d.available_quantity,
        'expires_on',d.expires_on,
        'status',d.status,
        'created_at',d.created_at,
        'interest_count',(select count(*) from public.deal_members m where m.deal_id=d.id),
        'joined_by_me',(d.id = any(v_my_joined))
      ) as item,
      d.created_at
    from public.deal_listings d
    where d.status <> 'closed'
      and (p_origin='all' or d.origin=p_origin)
      and (coalesce(p_category,'all')='all' or d.category=p_category)
      and (
        nullif(btrim(coalesce(p_search,'')),'') is null
        or concat_ws(' ',d.title,d.category,d.area_label,d.description,d.merchant_name) ilike '%'||btrim(p_search)||'%'
      )
    limit 100
  ) q;

  return jsonb_build_object(
    'deals',v_deals,
    'total',v_total,
    'active',v_active
  );
end;
$$;

create or replace function public.create_deal(
  p_creator_token uuid,
  p_origin text,
  p_title text,
  p_category text,
  p_area_label text,
  p_description text default '',
  p_target_people integer default 10,
  p_target_price text default '',
  p_merchant_name text default '',
  p_offer_price text default '',
  p_available_quantity integer default null,
  p_expires_on date default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  v_id uuid;
  v_title text := regexp_replace(btrim(coalesce(p_title,'')), '[[:space:]]+', ' ', 'g');
  v_category text := regexp_replace(btrim(coalesce(p_category,'')), '[[:space:]]+', ' ', 'g');
  v_area text := regexp_replace(btrim(coalesce(p_area_label,'')), '[[:space:]]+', ' ', 'g');
  v_merchant text := regexp_replace(btrim(coalesce(p_merchant_name,'')), '[[:space:]]+', ' ', 'g');
begin
  if p_creator_token is null then raise exception 'Thiếu mã người khởi xướng.'; end if;
  if p_origin not in ('community','merchant') then raise exception 'Loại deal không hợp lệ.'; end if;
  if char_length(v_title) < 4 or char_length(v_title) > 100 then raise exception 'Tên deal cần từ 4 đến 100 ký tự.'; end if;
  if char_length(v_category) < 2 or char_length(v_category) > 40 then raise exception 'Hãy chọn danh mục hợp lệ.'; end if;
  if char_length(v_area) < 2 or char_length(v_area) > 100 then raise exception 'Hãy nhập khu vực phù hợp.'; end if;
  if p_target_people is null or p_target_people < 2 or p_target_people > 10000 then raise exception 'Số người mục tiêu phải từ 2 đến 10.000.'; end if;
  if char_length(coalesce(p_description,'')) > 600 then raise exception 'Mô tả tối đa 600 ký tự.'; end if;
  if p_expires_on is not null and p_expires_on < (now() at time zone 'Asia/Ho_Chi_Minh')::date then raise exception 'Ngày kết thúc không thể ở quá khứ.'; end if;

  if p_origin='merchant' then
    if char_length(v_merchant) < 2 then raise exception 'Cần tên quán hoặc nhà cung cấp.'; end if;
    if char_length(btrim(coalesce(p_offer_price,''))) < 2 then raise exception 'Cần mô tả giá hoặc điều kiện ưu đãi.'; end if;
    if p_available_quantity is not null and p_available_quantity < 1 then raise exception 'Số lượng cần lớn hơn 0.'; end if;
  end if;

  if not public.consume_public_rate_limit(p_creator_token,'deal_create') then
    raise exception 'Bạn đã tạo quá nhiều deal trong thời gian ngắn. Vui lòng thử lại sau.';
  end if;

  insert into public.deal_listings(
    creator_token,origin,title,category,area_label,description,target_people,
    target_price,merchant_name,offer_price,available_quantity,expires_on,status
  )
  values(
    p_creator_token,p_origin,v_title,v_category,v_area,
    left(coalesce(p_description,''),600),p_target_people,
    left(coalesce(p_target_price,''),80),v_merchant,left(coalesce(p_offer_price,''),80),
    p_available_quantity,p_expires_on,'gathering'
  )
  returning id into v_id;

  return jsonb_build_object('id',v_id,'status','gathering');
end;
$$;

create or replace function public.join_deal(p_deal_id uuid, p_visitor_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  v_status text;
  v_count integer;
  v_inserted integer := 0;
begin
  if p_deal_id is null or p_visitor_token is null then raise exception 'Thiếu thông tin tham gia deal.'; end if;

  select status into v_status
  from public.deal_listings where id=p_deal_id;

  if not found then raise exception 'Không tìm thấy deal.'; end if;
  if v_status not in ('gathering','negotiating') then raise exception 'Deal hiện không nhận thêm người quan tâm.'; end if;

  if not exists(select 1 from public.deal_members where deal_id=p_deal_id and visitor_token=p_visitor_token) then
    if not public.consume_public_rate_limit(p_visitor_token,'deal_join') then
      raise exception 'Bạn đã tham gia quá nhiều deal trong thời gian ngắn. Thử lại sau.';
    end if;
    insert into public.deal_members(deal_id,visitor_token)
    values(p_deal_id,p_visitor_token)
    on conflict(deal_id,visitor_token) do nothing;
    get diagnostics v_inserted=row_count;
  end if;

  select count(*) into v_count from public.deal_members where deal_id=p_deal_id;
  return jsonb_build_object('joined',true,'inserted',v_inserted=1,'interest_count',v_count);
end;
$$;

create or replace function public.update_deal_status(
  p_deal_id uuid,
  p_creator_token uuid,
  p_status text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
begin
  if p_deal_id is null or p_creator_token is null then raise exception 'Thiếu quyền quản lý deal.'; end if;
  if p_status not in ('gathering','negotiating','connected','paused','closed') then
    raise exception 'Trạng thái deal không hợp lệ.';
  end if;

  update public.deal_listings
  set status=p_status, updated_at=now()
  where id=p_deal_id and creator_token=p_creator_token;

  if not found then raise exception 'Không tìm thấy deal hoặc mã quản lý không hợp lệ.'; end if;
  return true;
end;
$$;

revoke all on function public.get_deal_board(text,text,text,uuid) from public;
revoke all on function public.create_deal(uuid,text,text,text,text,text,integer,text,text,text,integer,date) from public;
revoke all on function public.join_deal(uuid,uuid) from public;
revoke all on function public.update_deal_status(uuid,uuid,text) from public;

grant execute on function public.get_deal_board(text,text,text,uuid) to anon, authenticated;
grant execute on function public.create_deal(uuid,text,text,text,text,text,integer,text,text,text,integer,date) to anon, authenticated;
grant execute on function public.join_deal(uuid,uuid) to anon, authenticated;
grant execute on function public.update_deal_status(uuid,uuid,text) to anon, authenticated;

commit;