-- Attribute the initial mì bò kho idea to member feedback reported by the project owner.
-- No contributor name or contact detail is stored; this is not a signup or a vote.
update public.dish_ideas
set source = 'member'
where lower(dish_name) = lower('Mì bò kho')
  and source = 'starter';
