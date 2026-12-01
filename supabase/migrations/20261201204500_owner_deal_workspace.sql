create or replace function public.get_my_deals(p_creator_tokens uuid[])
returns jsonb
language sql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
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
    'interest_count',(select count(*) from public.deal_members m where m.deal_id=d.id)
  ) order by d.created_at desc), '[]'::jsonb)
  from public.deal_listings d
  where d.creator_token = any(coalesce(p_creator_tokens, '{}'::uuid[]))
$$;

revoke all on function public.get_my_deals(uuid[]) from public;
grant execute on function public.get_my_deals(uuid[]) to anon, authenticated;
