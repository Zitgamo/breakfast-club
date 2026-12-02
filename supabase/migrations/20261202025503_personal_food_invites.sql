-- Personal Breakfast Club invite flow: one dish + one restaurant + a shareable invite.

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
  v_area text := coalesce(nullif(regexp_replace(btrim(coalesce(p_area_label,'')), '[[:space:]]+', ' ', 'g'),''),'Chưa ghi');
  v_merchant text := regexp_replace(btrim(coalesce(p_merchant_name,'')), '[[:space:]]+', ' ', 'g');
  v_url text := btrim(coalesce(p_discussion_url,''));
  v_description text := btrim(coalesce(p_description,''));
begin
  if p_creator_token is null then raise exception 'Thiếu mã người khởi xướng.'; end if;
  if p_origin not in ('community','merchant') then raise exception 'Loại lời rủ không hợp lệ.'; end if;
  if char_length(v_title) < 2 or char_length(v_title) > 100 then raise exception 'Tên món cần từ 2 đến 100 ký tự.'; end if;
  if char_length(v_category) < 2 or char_length(v_category) > 40 then raise exception 'Loại món không hợp lệ.'; end if;
  if char_length(v_area) < 2 or char_length(v_area) > 100 then raise exception 'Khu vực không hợp lệ.'; end if;
  if p_target_people is null or p_target_people < 2 or p_target_people > 10000 then raise exception 'Số người mục tiêu không hợp lệ.'; end if;
  if char_length(v_description) > 600 then raise exception 'Ghi chú tối đa 600 ký tự.'; end if;
  if p_expires_on is not null and p_expires_on < (now() at time zone 'Asia/Ho_Chi_Minh')::date then raise exception 'Ngày kết thúc không thể ở quá khứ.'; end if;
  if v_url <> '' and (v_url !~* '^https://' or v_url ~ '[[:space:]]') then raise exception 'Link trao đổi phải bắt đầu bằng https:// và không chứa khoảng trắng.'; end if;
  if p_origin='community' then
    if v_category <> 'Món ngon' then raise exception 'Lời rủ cá nhân phải thuộc loại Món ngon.'; end if;
    if char_length(v_merchant) < 2 then raise exception 'Nhập tên quán để bạn bè biết điểm hẹn.'; end if;
  end if;
  if p_origin='merchant' then
    if char_length(v_merchant) < 2 then raise exception 'Cần tên quán hoặc nhà cung cấp.'; end if;
    if char_length(btrim(coalesce(p_offer_price,''))) < 2 then raise exception 'Cần mô tả giá hoặc điều kiện ưu đãi.'; end if;
    if p_available_quantity is not null and p_available_quantity < 1 then raise exception 'Số lượng cần lớn hơn 0.'; end if;
  end if;
  if not public.consume_public_rate_limit(p_creator_token,'deal_create') then raise exception 'Bạn tạo quá nhiều lời rủ trong thời gian ngắn. Thử lại sau.'; end if;
  insert into public.deal_listings(creator_token,origin,title,category,area_label,description,target_people,target_price,merchant_name,offer_price,available_quantity,expires_on,discussion_url,status)
  values(p_creator_token,p_origin,v_title,v_category,v_area,left(v_description,600),p_target_people,left(coalesce(p_target_price,''),80),v_merchant,left(coalesce(p_offer_price,''),80),p_available_quantity,p_expires_on,v_url,'gathering')
  returning id into v_id;
  return jsonb_build_object('id',v_id,'status','gathering');
end;
$$;
revoke all on function public.create_deal(uuid,text,text,text,text,text,integer,text,text,text,integer,date,text) from public;
grant execute on function public.create_deal(uuid,text,text,text,text,text,integer,text,text,text,integer,date,text) to anon, authenticated;
