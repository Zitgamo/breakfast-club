-- Tighten admin menu status validation so only confirmed dishes are labeled available.
create or replace function public.set_weekly_menu_day(
  p_menu_date date,
  p_dish_id uuid,
  p_status text,
  p_note text default ''
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  v_role text;
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  select role into v_role from public.app_users where user_id = auth.uid();
  if v_role is distinct from 'admin' then
    raise exception 'Chỉ quản trị viên mới được cập nhật lịch món.';
  end if;
  if p_status not in ('proposed','available','sold_out','weekend_only','community_choice') then
    raise exception 'Trạng thái món không hợp lệ.';
  end if;
  if p_menu_date < v_today - 7 or p_menu_date > v_today + 21 then
    raise exception 'Ngày cập nhật nằm ngoài khoảng lịch cho phép.';
  end if;
  if p_dish_id is not null and not exists(select 1 from public.dish_ideas where id = p_dish_id) then
    raise exception 'Không tìm thấy món đã chọn.';
  end if;
  if p_status in ('available','sold_out','weekend_only') and p_dish_id is null then
    raise exception 'Hãy chọn món cụ thể trước khi cập nhật trạng thái quán.';
  end if;
  if p_status = 'weekend_only' and extract(isodow from p_menu_date) < 6 then
    raise exception 'Chỉ đánh dấu cuối tuần cho thứ Bảy hoặc Chủ nhật.';
  end if;

  insert into public.weekly_menu(menu_date,dish_id,availability_status,note,updated_by,updated_at)
  values(p_menu_date,p_dish_id,p_status,left(coalesce(p_note,''),200),auth.uid(),now())
  on conflict(menu_date) do update set
    dish_id = excluded.dish_id,
    availability_status = excluded.availability_status,
    note = excluded.note,
    updated_by = excluded.updated_by,
    updated_at = now();

  return true;
end;
$$;

revoke all on function public.set_weekly_menu_day(date,uuid,text,text) from public;
grant execute on function public.set_weekly_menu_day(date,uuid,text,text) to authenticated;