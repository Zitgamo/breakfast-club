-- Breakfast Club v3: add anonymous 7:30 intent poll to an existing Supabase project.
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
 insert into public.order_time_poll_votes(visitor_token,choice) values(p_visitor_token,p_choice)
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