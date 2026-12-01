-- Breakfast Club v6: community-led weekly menu, dish suggestions and next-day voting.
-- Stores only random browser tokens, proposed dish names and votes. No contact details,
-- payment, order or delivery handling is introduced.

begin;

create table if not exists public.dish_ideas (
  id uuid primary key default gen_random_uuid(),
  dish_name text not null check (char_length(btrim(dish_name)) between 2 and 60),
  source text not null default 'member' check (source in ('member','starter')),
  submitted_by uuid,
  created_at timestamptz not null default now(),
  is_active boolean not null default true
);

create unique index if not exists dish_ideas_normalized_name_uidx
  on public.dish_ideas (lower(regexp_replace(btrim(dish_name), '[[:space:]]+', ' ', 'g')));

create table if not exists public.daily_dish_votes (
  vote_date date not null,
  visitor_token uuid not null,
  dish_id uuid not null references public.dish_ideas(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (vote_date, visitor_token)
);

create index if not exists daily_dish_votes_dish_date_idx
  on public.daily_dish_votes(dish_id, vote_date);

create table if not exists public.weekly_menu (
  menu_date date primary key,
  dish_id uuid references public.dish_ideas(id) on delete set null,
  availability_status text not null default 'proposed'
    check (availability_status in ('proposed','available','sold_out','weekend_only','community_choice')),
  note text not null default '',
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

alter table public.dish_ideas enable row level security;
alter table public.daily_dish_votes enable row level security;
alter table public.weekly_menu enable row level security;
revoke all on public.dish_ideas from anon, authenticated;
revoke all on public.daily_dish_votes from anon, authenticated;
revoke all on public.weekly_menu from anon, authenticated;

-- Initial idea list is explicitly a starting point for community input, not a restaurant menu.
insert into public.dish_ideas(dish_name, source) values
  ('Phở','starter'),
  ('Bún bò','starter'),
  ('Mì bò kho','starter'),
  ('Bún riêu','starter'),
  ('Cơm tấm','starter')
on conflict do nothing;

-- A seven-day draft. Every entry remains "proposed" until a restaurant confirms availability.
with week as (
  select date_trunc('week', (now() at time zone 'Asia/Ho_Chi_Minh'))::date as monday
),
draft(day_offset, dish_name, status, note) as (
  values
    (0, 'Phở', 'proposed', 'Món mở màn hiện tại'),
    (1, 'Bún bò', 'proposed', 'Món gợi ý luân phiên'),
    (2, 'Mì bò kho', 'proposed', 'Nhu cầu được thành viên đề xuất'),
    (3, 'Bún riêu', 'proposed', 'Món gợi ý quanh khu vực'),
    (4, 'Cơm tấm', 'proposed', 'Món gợi ý quanh khu vực'),
    (5, null, 'community_choice', 'Chờ cộng đồng bình chọn'),
    (6, null, 'community_choice', 'Chờ cộng đồng bình chọn')
)
insert into public.weekly_menu(menu_date,dish_id,availability_status,note)
select week.monday + draft.day_offset,
       ideas.id,
       draft.status,
       draft.note
from week
cross join draft
left join public.dish_ideas ideas on ideas.dish_name = draft.dish_name
on conflict (menu_date) do nothing;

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

create or replace function public.submit_dish_suggestion(p_visitor_token uuid, p_dish_name text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  v_name text;
  v_id uuid;
begin
  if p_visitor_token is null then
    raise exception 'Thiếu mã phiên góp ý.';
  end if;
  v_name := regexp_replace(btrim(coalesce(p_dish_name,'')), '[[:space:]]+', ' ', 'g');
  if char_length(v_name) < 2 or char_length(v_name) > 60 then
    raise exception 'Tên món cần từ 2 đến 60 ký tự.';
  end if;

  select id into v_id
  from public.dish_ideas
  where lower(regexp_replace(btrim(dish_name), '[[:space:]]+', ' ', 'g')) = lower(v_name)
    and is_active = true
  limit 1;

  if found then
    return jsonb_build_object('created', false, 'id', v_id, 'dish_name', v_name);
  end if;

  if not public.consume_public_rate_limit(p_visitor_token, 'poll') then
    raise exception 'Bạn đã gửi góp ý quá nhanh. Vui lòng thử lại sau.';
  end if;

  insert into public.dish_ideas(dish_name, source, submitted_by)
  values (v_name, 'member', p_visitor_token)
  returning id into v_id;

  return jsonb_build_object('created', true, 'id', v_id, 'dish_name', v_name);
exception
  when unique_violation then
    select id into v_id
    from public.dish_ideas
    where lower(regexp_replace(btrim(dish_name), '[[:space:]]+', ' ', 'g')) = lower(v_name)
    limit 1;
    return jsonb_build_object('created', false, 'id', v_id, 'dish_name', v_name);
end;
$$;

create or replace function public.cast_dish_vote(p_visitor_token uuid, p_dish_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  v_vote_date date := (now() at time zone 'Asia/Ho_Chi_Minh')::date + 1;
  v_old uuid;
  v_rows integer := 0;
begin
  if p_visitor_token is null then
    raise exception 'Thiếu mã phiên bình chọn.';
  end if;
  if not exists(select 1 from public.dish_ideas where id = p_dish_id and is_active = true) then
    raise exception 'Món này không còn trong danh sách bình chọn.';
  end if;

  select dish_id into v_old
  from public.daily_dish_votes
  where vote_date = v_vote_date and visitor_token = p_visitor_token;

  if v_old is distinct from p_dish_id then
    if not public.consume_public_rate_limit(p_visitor_token, 'poll') then
      raise exception 'Bạn đã bình chọn hoặc đổi phiếu quá nhiều lần. Vui lòng thử lại sau.';
    end if;

    insert into public.daily_dish_votes(vote_date, visitor_token, dish_id)
    values(v_vote_date, p_visitor_token, p_dish_id)
    on conflict(vote_date, visitor_token)
    do update set dish_id = excluded.dish_id, updated_at = now()
    where public.daily_dish_votes.dish_id is distinct from excluded.dish_id;

    get diagnostics v_rows = row_count;
  end if;

  return jsonb_build_object('changed', v_rows > 0, 'vote_date', v_vote_date);
end;
$$;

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

revoke all on function public.get_dish_board(uuid) from public;
revoke all on function public.submit_dish_suggestion(uuid,text) from public;
revoke all on function public.cast_dish_vote(uuid,uuid) from public;
revoke all on function public.set_weekly_menu_day(date,uuid,text,text) from public;
grant execute on function public.get_dish_board(uuid) to anon, authenticated;
grant execute on function public.submit_dish_suggestion(uuid,text) to anon, authenticated;
grant execute on function public.cast_dish_vote(uuid,uuid) to anon, authenticated;
grant execute on function public.set_weekly_menu_day(date,uuid,text,text) to authenticated;

commit;