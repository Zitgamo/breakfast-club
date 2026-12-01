-- Keep the seven-day menu proposal visible every week without claiming restaurant availability.
-- When no rows exist for a new week, return a virtual draft; the first admin edit persists a day.

create or replace function public.get_dish_board(p_visitor_token uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_week_start date;
  v_menu jsonb;
  v_history jsonb;
  v_ideas jsonb;
  v_my_vote uuid;
begin
  v_week_start := date_trunc('week', v_today::timestamp)::date;

  if exists (
    select 1 from public.weekly_menu
    where menu_date between v_week_start and v_week_start + 6
  ) then
    select coalesce(jsonb_agg(jsonb_build_object(
      'menu_date', m.menu_date,
      'dish_id', m.dish_id,
      'dish_name', coalesce(i.dish_name, 'Cộng đồng bình chọn'),
      'status', m.availability_status,
      'note', m.note
    ) order by m.menu_date), '[]'::jsonb)
    into v_menu
    from public.weekly_menu m
    left join public.dish_ideas i on i.id = m.dish_id
    where m.menu_date between v_week_start and v_week_start + 6;
  else
    with draft(day_offset, dish_name, status, note) as (
      values
        (0, 'Phở', 'proposed', 'Gợi ý luân phiên, chưa xác nhận với quán'),
        (1, 'Bún bò', 'proposed', 'Gợi ý luân phiên, chưa xác nhận với quán'),
        (2, 'Mì bò kho', 'proposed', 'Nhu cầu được thành viên đề xuất'),
        (3, 'Bún riêu', 'proposed', 'Gợi ý quanh khu vực, chưa xác nhận với quán'),
        (4, 'Cơm tấm', 'proposed', 'Gợi ý quanh khu vực, chưa xác nhận với quán'),
        (5, null, 'community_choice', 'Chờ cộng đồng bình chọn'),
        (6, null, 'community_choice', 'Chờ cộng đồng bình chọn')
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'menu_date', v_week_start + d.day_offset,
      'dish_id', i.id,
      'dish_name', coalesce(i.dish_name, 'Cộng đồng bình chọn'),
      'status', d.status,
      'note', d.note
    ) order by d.day_offset), '[]'::jsonb)
    into v_menu
    from draft d
    left join public.dish_ideas i on i.dish_name = d.dish_name;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'menu_date', h.menu_date,
    'dish_name', i.dish_name,
    'status', h.availability_status
  ) order by h.menu_date desc), '[]'::jsonb)
  into v_history
  from (
    select menu_date, dish_id, availability_status
    from public.weekly_menu
    where menu_date < v_week_start
      and availability_status in ('available','sold_out','weekend_only')
    order by menu_date desc
    limit 7
  ) h
  join public.dish_ideas i on i.id = h.dish_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id,
    'dish_name', i.dish_name,
    'source', i.source,
    'votes', coalesce(v.vote_count, 0)
  ) order by coalesce(v.vote_count, 0) desc, i.created_at desc), '[]'::jsonb)
  into v_ideas
  from public.dish_ideas i
  left join (
    select dish_id, count(*)::integer as vote_count
    from public.daily_dish_votes
    where vote_date = v_today + 1
    group by dish_id
  ) v on v.dish_id = i.id
  where i.is_active = true;

  if p_visitor_token is not null then
    select dish_id into v_my_vote
    from public.daily_dish_votes
    where vote_date = v_today + 1 and visitor_token = p_visitor_token;
  end if;

  return jsonb_build_object(
    'week_start', v_week_start,
    'vote_date', v_today + 1,
    'weekly_menu', v_menu,
    'menu_history', v_history,
    'ideas', v_ideas,
    'my_vote', v_my_vote
  );
end;
$$;

revoke all on function public.get_dish_board(uuid) from public;
grant execute on function public.get_dish_board(uuid) to anon, authenticated;