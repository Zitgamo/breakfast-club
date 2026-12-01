-- Add a direct external discussion channel so a deal actually connects its members.
-- The creator supplies a group/chat/business URL. Public users see it only after joining.

begin;

alter table public.deal_listings
  add column if not exists discussion_url text not null default ''
  check (char_length(discussion_url) <= 500);

drop function if exists public.create_deal(uuid,text,text,text,text,text,integer,text,text,text,integer,date);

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
  p_expires_on date default null,
  p_discussion_url text default ''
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
  v_url text := btrim(coalesce(p_discussion_url,''));
begin
  if p_creator_token is null then raise exception 'Thiếu mã người khởi xướng.'; end if;
  if p_origin not in ('community','merchant') then raise exception 'Loại deal không hợp lệ.'; end if;
  if char_length(v_title) < 4 or char_length(v_title) > 100 then raise exception 'Tên deal cần từ 4 đến 100 ký tự.'; end if;
  if char_length(v_category) < 2 or char_length(v_category) > 40 then raise exception 'Hãy chọn danh mục hợp lệ.'; end if;
  if char_length(v_area) < 2 or char_length(v_area) > 100 then raise exception 'Hãy nhập khu vực phù hợp.'; end if;
  if p_target_people is null or p_target_people < 2 or p_target_people > 10000 then raise exception 'Số người mục tiêu phải từ 2 đến 10.000.'; end if;
  if char_length(coalesce(p_description,'')) > 600 then raise exception 'Mô tả tối đa 600 ký tự.'; end if;
  if p_expires_on is not null and p_expires_on < (now() at time zone 'Asia/Ho_Chi_Minh')::date then raise exception 'Ngày kết thúc không thể ở quá khứ.'; end if;
  if v_url <> '' and (v_url !~* '^https://' or v_url ~ '[[:space:]]') then
    raise exception 'Link trao đổi phải bắt đầu bằng https:// và không chứa khoảng trắng.';
  end if;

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
    target_price,merchant_name,offer_price,available_quantity,expires_on,discussion_url,status
  )
  values(
    p_creator_token,p_origin,v_title,v_category,v_area,
    left(coalesce(p_description,''),600),p_target_people,
    left(coalesce(p_target_price,''),80),v_merchant,left(coalesce(p_offer_price,''),80),
    p_available_quantity,p_expires_on,v_url,'gathering'
  )
  returning id into v_id;

  return jsonb_build_object('id',v_id,'status','gathering');
end;
$$;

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
    and (nullif(btrim(coalesce(p_search,'')),'') is null
      or concat_ws(' ',d.title,d.category,d.area_label,d.description,d.merchant_name) ilike '%'||btrim(p_search)||'%');

  select count(*) into v_active
  from public.deal_listings d
  where d.status in ('gathering','negotiating')
    and (p_origin='all' or d.origin=p_origin)
    and (coalesce(p_category,'all')='all' or d.category=p_category)
    and (nullif(btrim(coalesce(p_search,'')),'') is null
      or concat_ws(' ',d.title,d.category,d.area_label,d.description,d.merchant_name) ilike '%'||btrim(p_search)||'%');

  select coalesce(jsonb_agg(item order by created_at desc), '[]'::jsonb)
  into v_deals
  from (
    select
      jsonb_build_object(
        'id',d.id,'origin',d.origin,'title',d.title,'category',d.category,
        'area_label',d.area_label,'description',d.description,'target_people',d.target_people,
        'target_price',d.target_price,'merchant_name',d.merchant_name,'offer_price',d.offer_price,
        'available_quantity',d.available_quantity,'expires_on',d.expires_on,'status',d.status,
        'created_at',d.created_at,
        'interest_count',(select count(*) from public.deal_members m where m.deal_id=d.id),
        'joined_by_me',(d.id = any(v_my_joined)),
        'has_discussion_channel',(d.discussion_url <> ''),
        'discussion_url',case when d.id = any(v_my_joined) then d.discussion_url else '' end
      ) as item,
      d.created_at
    from public.deal_listings d
    where d.status <> 'closed'
      and (p_origin='all' or d.origin=p_origin)
      and (coalesce(p_category,'all')='all' or d.category=p_category)
      and (nullif(btrim(coalesce(p_search,'')),'') is null
        or concat_ws(' ',d.title,d.category,d.area_label,d.description,d.merchant_name) ilike '%'||btrim(p_search)||'%')
    limit 100
  ) q;

  return jsonb_build_object('deals',v_deals,'total',v_total,'active',v_active);
end;
$$;

create or replace function public.get_my_deals(p_creator_tokens uuid[])
returns jsonb
language sql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',d.id,'origin',d.origin,'title',d.title,'category',d.category,
    'area_label',d.area_label,'description',d.description,'target_people',d.target_people,
    'target_price',d.target_price,'merchant_name',d.merchant_name,'offer_price',d.offer_price,
    'available_quantity',d.available_quantity,'expires_on',d.expires_on,'status',d.status,
    'created_at',d.created_at,'discussion_url',d.discussion_url,
    'interest_count',(select count(*) from public.deal_members m where m.deal_id=d.id)
  ) order by d.created_at desc), '[]'::jsonb)
  from public.deal_listings d
  where d.creator_token = any(coalesce(p_creator_tokens, '{}'::uuid[]))
$$;

create or replace function public.set_deal_discussion_url(
  p_deal_id uuid,
  p_creator_token uuid,
  p_discussion_url text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  v_url text := btrim(coalesce(p_discussion_url,''));
begin
  if p_deal_id is null or p_creator_token is null then raise exception 'Thiếu quyền quản lý deal.'; end if;
  if char_length(v_url) > 500 then raise exception 'Link trao đổi tối đa 500 ký tự.'; end if;
  if v_url <> '' and (v_url !~* '^https://' or v_url ~ '[[:space:]]') then
    raise exception 'Link trao đổi phải bắt đầu bằng https:// và không chứa khoảng trắng.';
  end if;
  update public.deal_listings
  set discussion_url=v_url,updated_at=now()
  where id=p_deal_id and creator_token=p_creator_token;
  if not found then raise exception 'Không tìm thấy deal hoặc mã quản lý không hợp lệ.'; end if;
  return true;
end;
$$;

revoke all on function public.create_deal(uuid,text,text,text,text,text,integer,text,text,text,integer,date,text) from public;
revoke all on function public.get_deal_board(text,text,text,uuid) from public;
revoke all on function public.get_my_deals(uuid[]) from public;
revoke all on function public.set_deal_discussion_url(uuid,uuid,text) from public;
grant execute on function public.create_deal(uuid,text,text,text,text,text,integer,text,text,text,integer,date,text) to anon, authenticated;
grant execute on function public.get_deal_board(text,text,text,uuid) to anon, authenticated;
grant execute on function public.get_my_deals(uuid[]) to anon, authenticated;
grant execute on function public.set_deal_discussion_url(uuid,uuid,text) to anon, authenticated;

commit;