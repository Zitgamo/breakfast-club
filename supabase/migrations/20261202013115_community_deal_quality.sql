-- Enforce the two community deal types at the database boundary.
-- Drinks require a named brand; food requires a named restaurant.
-- Both require one supported reason and a concrete creator explanation.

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
  v_description text := btrim(coalesce(p_description,''));
  v_reason text;
  v_detail text;
begin
  if p_creator_token is null then raise exception 'Thiếu mã người khởi xướng.'; end if;
  if p_origin not in ('community','merchant') then raise exception 'Loại deal không hợp lệ.'; end if;
  if char_length(v_title) < 4 or char_length(v_title) > 100 then raise exception 'Tên deal cần từ 4 đến 100 ký tự.'; end if;
  if char_length(v_category) < 2 or char_length(v_category) > 40 then raise exception 'Hãy chọn danh mục hợp lệ.'; end if;
  if char_length(v_area) < 2 or char_length(v_area) > 100 then raise exception 'Hãy nhập khu vực phù hợp.'; end if;
  if p_target_people is null or p_target_people < 2 or p_target_people > 10000 then raise exception 'Số người mục tiêu phải từ 2 đến 10.000.'; end if;
  if char_length(v_description) > 600 then raise exception 'Mô tả tối đa 600 ký tự.'; end if;
  if p_expires_on is not null and p_expires_on < (now() at time zone 'Asia/Ho_Chi_Minh')::date then raise exception 'Ngày kết thúc không thể ở quá khứ.'; end if;
  if v_url <> '' and (v_url !~* '^https://' or v_url ~ '[[:space:]]') then
    raise exception 'Link trao đổi phải bắt đầu bằng https:// và không chứa khoảng trắng.';
  end if;

  if p_origin='community' then
    if v_category not in ('Đồ uống','Món ăn') then
      raise exception 'Chọn loại deal: Đồ uống hoặc Món ăn.';
    end if;

    if v_category='Đồ uống' then
      if char_length(v_merchant) < 2 then
        raise exception 'Đồ uống cần có tên thương hiệu.';
      end if;

      v_reason := split_part(v_description,'.',1);
      v_detail := btrim(substr(v_description,char_length(v_reason)+2));
      if v_reason not in (
        'Món signature của thương hiệu',
        'Công thức hoặc hương vị riêng',
        'Thức uống đáng thử vì giá tốt'
      ) then
        raise exception 'Chọn lý do hợp lệ cho deal đồ uống.';
      end if;
      if char_length(v_detail) < 10 then
        raise exception 'Hãy mô tả cụ thể ít nhất 10 ký tự về thức uống đáng thử.';
      end if;
    else
      if char_length(v_merchant) < 2 then
        raise exception 'Món ăn cần có tên quán đề xuất.';
      end if;

      v_reason := split_part(v_description,'.',1);
      v_detail := btrim(substr(v_description,char_length(v_reason)+2));
      if v_reason not in (
        'Quán nổi bật trong khu vực',
        'Món signature khó tìm',
        'Công thức hoặc nguyên liệu đặc biệt',
        'Đặc sản địa phương',
        'Chất lượng xứng đáng với giá'
      ) then
        raise exception 'Chọn lý do hợp lệ cho deal món ăn.';
      end if;
      if char_length(v_detail) < 10 then
        raise exception 'Hãy giải thích ít nhất 10 ký tự vì sao món ăn hoặc quán này đáng thử.';
      end if;
    end if;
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
    left(v_description,600),p_target_people,
    left(coalesce(p_target_price,''),80),v_merchant,left(coalesce(p_offer_price,''),80),
    p_available_quantity,p_expires_on,v_url,'gathering'
  )
  returning id into v_id;

  return jsonb_build_object('id',v_id,'status','gathering');
end;
$$;

revoke all on function public.create_deal(uuid,text,text,text,text,text,integer,text,text,text,integer,date,text) from public;
grant execute on function public.create_deal(uuid,text,text,text,text,text,integer,text,text,text,integer,date,text) to anon, authenticated;
