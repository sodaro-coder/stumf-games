-- DRAFT: coin economy fixes on the server. NOT APPLIED: needs the owner's yes. Nobody has run this against the game's database.
-- It was loaded and exercised only in a throwaway local PostgreSQL 16 (supabase.sql + a stand-in for Supabase's auth schema):
-- tools/econ/pgtest.sh in the repo runs those checks again. Each part says what it closes, from audit 08 (E1..E12).
--
-- What it does, in plain lines:
--   1. E3  Sticker Capsule loop: the server prices stickers the way the game shows them (half value, no wear, no Tally double).
--          Expected instant sell of a capsule: 161 coins on a 150-coin price (107%) -> 84 (56%). It LOWERS the sell price of
--          stickers people already own to the price the game has always shown them. Owner's call: coins can be bought with money.
--   2. E1  Level/pass farming: XP for the 'match' kind is capped at 1,300 a call (the most a real match can pay is about 1,290),
--          and all XP at 25,000 a day per account (the bot simulation measured about 3,000 XP an hour of 5v5 play, so about 8 hours).
--          Level 50 now takes at least 10 days instead of about 121 calls.
--   3. E1/E2 Match results: at most one paid 'match' result every 45 seconds per account (the shortest
--          1v1 against a bot in 180 simulated ones took 64 s from start to finish; a 5v5 averages about 5 minutes).
--          A refused one pays 0 coins and 0 XP and is not counted for the prize pool. Quest and daily kinds are unchanged.
--   4. E5  Ranked farming: the 50 coins for a ranked win are paid only if a 'match' result came in the last 5 minutes, and for at
--          most 20 wins a day. Rank changes and rank-up payouts are unchanged (they are paid once per tier, ever).
--   5. E6  Tournament points: at most one cs_tour_add a minute per account (extra calls add nothing and return the total).
--   6. E8  Trade-up duplication: the 10 inputs are locked, and the output is made only if exactly 10 rows were deleted.
--   7. E10 Sticker duplication: the sticker is locked, and it is applied only if it was really deleted.
--   8. E12 The House never stocks Season 2 pass items or the promo outfit (pass 1 was already excluded).
--
-- What it does NOT do (each needs the owner's own decision, see the economy report):
--   - E4 achievements: drafts/achievements-server-change.sql (a separate draft) covers cs_achieve. This file does not touch it.
--   - E9 (a trade racing an instant sell): not reproduced in the local test; both functions lock the two profile rows, which
--     already puts them one after the other. Left as it is.
--   - E7 feeder accounts and E11 wash trading: limits on gifts, trades and coin transfers restrict what people can do with coins
--     they may have bought. Not drafted.
--   - Nothing about top-up, payment, wallets, NFTs, sign-in, admin or what a bought coin is worth (case prices, the pool, the 80%
--     instant sell, the 5% fee are all unchanged).
--   - The real fix for E1/E2/E5/E6 is a match result the server can check (host-signed and confirmed by the other players).
--     These limits are a speed limit, not verification: a cheat can still report a perfect match every 45 seconds, inside the caps.
--
-- Same names, arguments and answers as today, so the current game keeps working unchanged. Safe to run again.
-- Rollback: the bottom of this file, commented out (the functions exactly as supabase.sql has them, and the two new columns dropped).

begin;

-- when the account last got a paid match result / tournament points; today's XP and paid ranked wins (econ_day says which day 'today' is)
alter table cs_profiles add column if not exists econ_last_match timestamptz;
alter table cs_profiles add column if not exists econ_last_tour timestamptz;
alter table cs_profiles add column if not exists econ_day int not null default 0;
alter table cs_profiles add column if not exists econ_xp_today int not null default 0;
alter table cs_profiles add column if not exists econ_rwin_today int not null default 0;

-- 1. stickers as the game prices them (skins.js itemInfo): half value, no wear, never doubled by a Tally
create or replace function cs_value(p_def text, p_float real, p_st boolean) returns int language sql stable set search_path = public as $$
  select round((array[20,60,200,700,2500,6000,6000])[c.tier + 1] * (case when c.kind = 'sticker' then 0.5 when c.kind = 'agent' then 1.5 when c.kind = 'emote' then 0.8 when p_float < 0.07 then 1.5 when p_float < 0.15 then 1.15 when p_float < 0.38 then 1
    when p_float < 0.45 then 0.85 else 0.7 end) * (case when p_st and c.kind <> 'sticker' then 2 else 1 end))::int from cs_catalog c where c.def = p_def
$$;

-- 2 + 3. rewards: one paid match result every 45 seconds, XP capped per call and per day
create or replace function cs_reward(p_kind text, p_coins int, p_xp int, p_detail jsonb) returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); d int := floor(extract(epoch from now()) / 86400); cap int; give int; gx int; lv0 int; lv1 int; r cs_profiles%rowtype; xt int;
begin
  if me is null then raise exception 'sign in first'; end if;
  cap := case p_kind when 'match' then 600 when 'quest' then 500 when 'daily' then 100 else 0 end;
  select * into r from cs_profiles where id = me for update;
  if p_kind = 'match' and r.econ_last_match is not null and r.econ_last_match > now() - interval '45 seconds' then   -- too soon after the last one: nothing paid, nothing counted
    return json_build_object('coins', r.coins, 'xp', r.xp, 'granted', 0);
  end if;
  if r.earn_day <> d then r.earned_today := 0; end if;
  xt := case when r.econ_day = d then r.econ_xp_today else 0 end;
  give := greatest(0, least(coalesce(p_coins, 0), cap, 4000 - r.earned_today));
  gx := greatest(0, least(coalesce(p_xp, 0), case when p_kind = 'match' then 1300 else 2000 end, 25000 - xt));
  lv0 := floor(sqrt(r.xp / 100.0)) + 1; lv1 := floor(sqrt((r.xp + gx) / 100.0)) + 1;
  update cs_profiles set coins = coins + give + 200 * (lv1 - lv0), xp = xp + gx, season_xp = season_xp + gx, earn_day = d, earned_today = r.earned_today + give,
    econ_day = d, econ_xp_today = xt + gx, econ_rwin_today = case when r.econ_day = d then econ_rwin_today else 0 end, econ_last_match = case when p_kind = 'match' then now() else econ_last_match end where id = me
    returning coins, xp into r.coins, r.xp;
  if p_kind = 'match' then perform cs_daily_stat(me, p_detail); end if;   -- today's prize-pool ranking
  return json_build_object('coins', r.coins, 'xp', r.xp, 'granted', give);
end $$;

-- 4. ranked: the win's 50 coins need a match result in the last 5 minutes, 20 paid wins a day
create or replace function cs_ranked(p_win boolean, p_draw boolean, p_k int, p_d int, p_vs_bots boolean) returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r cs_profiles%rowtype; dl int; t int; pay int := 0; i int; d int := floor(extract(epoch from now()) / 86400); wins int; paidwin boolean := false;
begin
  if me is null then raise exception 'sign in first'; end if;
  select * into r from cs_profiles where id = me for update;
  if r.ranked_last is not null and r.ranked_last > now() - interval '150 seconds' then raise exception 'One ranked result every few minutes'; end if;
  dl := case when p_draw then 0 when p_win then 25 else -20 end + greatest(-5, least(5, coalesce(p_k, 0) - coalesce(p_d, 0)));
  if p_draw then dl := 0; end if;
  if p_win and dl < 10 then dl := 10; end if;                 -- a win always gains
  if not p_win and not p_draw and dl > -8 then dl := -8; end if;  -- a loss always costs a little
  if p_vs_bots and dl > 0 then dl := dl / 2; end if;
  if r.ranked_n < 5 then dl := dl * 2; end if;
  r.rr := greatest(0, r.rr + dl); t := cs_rank_tier(r.rr);
  if t > r.ranked_best then for i in r.ranked_best + 1 .. t loop pay := pay + 300 * i; end loop; end if;
  wins := case when r.econ_day = d then r.econ_rwin_today else 0 end;
  if p_win and wins < 20 and r.econ_last_match is not null and r.econ_last_match > now() - interval '5 minutes' then pay := pay + 50; paidwin := true; end if;
  update cs_profiles set rr = r.rr, ranked_n = ranked_n + 1, ranked_w = ranked_w + (case when p_win then 1 else 0 end), ranked_best = greatest(ranked_best, t),
    ranked_last = now(), coins = coins + pay,
    econ_rwin_today = case when r.econ_day = d then econ_rwin_today else 0 end + (case when paidwin then 1 else 0 end),
    econ_xp_today = case when r.econ_day = d then econ_xp_today else 0 end, econ_day = d where id = me returning coins into r.coins;
  return json_build_object('rr', r.rr, 'delta', dl, 'tier', t, 'up', t > r.ranked_best, 'pay', pay, 'coins', r.coins, 'n', r.ranked_n + 1);
end $$;
revoke all on function cs_ranked(boolean, boolean, int, int, boolean) from public, anon;
grant execute on function cs_ranked(boolean, boolean, int, int, boolean) to authenticated;

-- 5. tournament points: one call a minute
create or replace function cs_tour_add(p_win boolean, p_draw boolean, p_k int) returns int language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); w int := floor(extract(epoch from now()) / 604800)::int; add int; tot int; last timestamptz;
begin
  if me is null then raise exception 'sign in first'; end if;
  select econ_last_tour into last from cs_profiles where id = me for update;
  if last is not null and last > now() - interval '60 seconds' then select pts into tot from cs_tour where week = w and uid = me; return coalesce(tot, 0); end if;
  update cs_profiles set econ_last_tour = now() where id = me;
  add := (case when p_win then 3 when p_draw then 1 else 0 end) + least(greatest(coalesce(p_k, 0), 0), 60) / 5;
  insert into cs_tour (week, uid, pts) values (w, me, add) on conflict (week, uid) do update set pts = cs_tour.pts + add returning pts into tot;
  return tot;
end $$;

-- 6. trade-up: lock the inputs, and make the output only if all 10 really went
create or replace function cs_tradeup(p_uids text[]) returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); n int; t int; tiers int; crates text[]; c text; pick text; fl real; isst boolean; u text; sd int; gone int;
begin
  if me is null then raise exception 'sign in first'; end if;
  if coalesce(array_length(p_uids, 1), 0) <> 10 or (select count(distinct x) from unnest(p_uids) x) <> 10 then raise exception 'Pick exactly 10 different skins'; end if;
  perform 1 from cs_items where uid = any(p_uids) and owner = me order by uid for update;   -- a second call with the same 10 waits here, then finds them gone
  select count(*), min(k.tier), count(distinct k.tier), array_agg(k.crate), avg(i.float), bool_and(i.st) into n, t, tiers, crates, fl, isst
    from cs_items i join cs_catalog k on k.def = i.def
    where i.uid = any(p_uids) and i.owner = me and k.kind = 'skin' and k.crate not in ('pass', 'pass2', 'promo')
      and not exists (select 1 from cs_listings l where l.uid = i.uid);
  if n <> 10 then raise exception 'All 10 must be your own case skins, not listed on the market'; end if;
  if tiers <> 1 then raise exception 'All 10 must be the same grade'; end if;
  c := crates[1 + floor(random() * 10)::int];   -- each input's case is one ticket
  select def into pick from cs_catalog where crate = c and tier = t + 1 and kind = 'skin' order by random() limit 1;
  if pick is null then select def into pick from cs_catalog where crate = any(crates) and tier = t + 1 and kind = 'skin' order by random() limit 1; end if;
  if pick is null then raise exception 'Nothing higher to trade up into from these cases'; end if;
  delete from cs_items where uid = any(p_uids) and owner = me;
  get diagnostics gone = row_count;
  if gone <> 10 then raise exception 'Those skins changed hands, try again'; end if;   -- (raising undoes the delete)
  u := md5(random()::text || clock_timestamp()::text || me::text); sd := floor(random() * 1000);
  insert into cs_items (uid, owner, def, float, st, seed) values (u, me, pick, fl, coalesce(isst, false), sd);
  insert into cs_log (actor, action, detail) values (me, 'tradeup', json_build_object('in', p_uids, 'out', pick)::jsonb);
  return json_build_object('uid', u, 'def', pick, 'float', fl, 'st', coalesce(isst, false), 'seed', sd);
end $$;
revoke all on function cs_tradeup(text[]) from public, anon;
grant execute on function cs_tradeup(text[]) to authenticated;

-- 7. stickers: lock the sticker, apply it only if it was really removed
create or replace function cs_sticker_apply(p_item text, p_sticker text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); sd text; cur jsonb; gone int;
begin
  if me is null then raise exception 'sign in first'; end if;
  select i.def into sd from cs_items i join cs_catalog k on k.def = i.def where i.uid = p_sticker and i.owner = me and k.kind = 'sticker' and not exists (select 1 from cs_listings l where l.uid = i.uid) for update of i;
  if sd is null then raise exception 'That sticker isn''t yours (or it''s on the market)'; end if;
  select i.stk into cur from cs_items i join cs_catalog k on k.def = i.def where i.uid = p_item and i.owner = me and k.kind = 'skin' for update of i;
  if cur is null then raise exception 'Pick one of your weapon skins'; end if;
  if jsonb_array_length(cur) >= 4 then raise exception 'That skin already has 4 stickers'; end if;
  delete from cs_items where uid = p_sticker and owner = me;
  get diagnostics gone = row_count;
  if gone <> 1 then raise exception 'That sticker isn''t yours any more'; end if;
  cur := cur || jsonb_build_array(jsonb_build_object('d', sd, 'w', 0));
  update cs_items set stk = cur where uid = p_item;
  return cur;
end $$;

-- 8. the House: never Season 2 pass items or the promo outfit
create or replace function cs_ai_restock() returns void language plpgsql security definer set search_path = public as $$
declare last timestamptz; need int; t int; pick text; kd text; fl real; sd int; sst boolean;
begin
  select m.at into last from cs_meta m where m.k = 'ai_restock' for update;
  if last is not null and last > now() - interval '30 minutes' then return; end if;
  insert into cs_meta (k, at) values ('ai_restock', now()) on conflict (k) do update set at = now();
  delete from cs_ai_listings where created < now() - interval '36 hours';
  delete from cs_ai_listings a using cs_catalog c where c.def = a.def and c.crate in ('pass', 'pass2', 'promo');   -- stock from before this change
  update cs_ai_listings a set price = cs_ai_price(a.def, a.float, a.st, a.seed) where a.id > 0;   -- (Supabase refuses an update without a where)   -- reprice with the latest sales
  select 90 - count(*) into need from cs_ai_listings;
  for i in 1 .. greatest(need, 0) loop
    t := case when random() < 0.40 then 0 when random() < 0.55 then 1 when random() < 0.6 then 2 when random() < 0.65 then 3 when random() < 0.7 then 4 when random() < 0.5 then 5 else 6 end;
    select def, kind into pick, kd from cs_catalog where tier = t and crate not in ('pass', 'pass2', 'promo') order by random() limit 1;
    if pick is null then continue; end if;
    fl := case when kd in ('agent', 'emote') then 0 else power(random(), 1.6) end; sst := kd in ('skin', 'knife') and random() < 0.08; sd := floor(random() * 1000);
    insert into cs_ai_listings (def, float, st, seed, price) values (pick, fl, sst, sd, cs_ai_price(pick, fl, sst, sd));
  end loop;
end $$;

commit;

-- ===== ROLLBACK (commented out). To undo this file: remove the leading '-- ' from every line below and run it. =====
-- It puts back the functions exactly as supabase.sql has them and drops the five new columns.
-- begin;
-- create or replace function cs_value(p_def text, p_float real, p_st boolean) returns int language sql stable set search_path = public as $$
--   select round((array[20,60,200,700,2500,6000,6000])[c.tier + 1] * (case when c.kind = 'agent' then 1.5 when c.kind = 'emote' then 0.8 when p_float < 0.07 then 1.5 when p_float < 0.15 then 1.15 when p_float < 0.38 then 1
--     when p_float < 0.45 then 0.85 else 0.7 end) * (case when p_st then 2 else 1 end))::int from cs_catalog c where c.def = p_def
-- $$;
-- create or replace function cs_reward(p_kind text, p_coins int, p_xp int, p_detail jsonb) returns json language plpgsql security definer set search_path = public as $$
-- declare me uuid := auth.uid(); d int := floor(extract(epoch from now()) / 86400); cap int; give int; gx int; lv0 int; lv1 int; r cs_profiles%rowtype;
-- begin
--   if me is null then raise exception 'sign in first'; end if;
--   cap := case p_kind when 'match' then 600 when 'quest' then 500 when 'daily' then 100 else 0 end;
--   select * into r from cs_profiles where id = me for update;
--   if r.earn_day <> d then r.earned_today := 0; end if;
--   give := greatest(0, least(coalesce(p_coins, 0), cap, 4000 - r.earned_today));
--   gx := greatest(0, least(coalesce(p_xp, 0), 2000));
--   lv0 := floor(sqrt(r.xp / 100.0)) + 1; lv1 := floor(sqrt((r.xp + gx) / 100.0)) + 1;
--   update cs_profiles set coins = coins + give + 200 * (lv1 - lv0), xp = xp + gx, season_xp = season_xp + gx, earn_day = d, earned_today = r.earned_today + give where id = me
--     returning coins, xp into r.coins, r.xp;
--   if p_kind = 'match' then perform cs_daily_stat(me, p_detail); end if;   -- today's prize-pool ranking
--   return json_build_object('coins', r.coins, 'xp', r.xp, 'granted', give);
-- end $$;
-- create or replace function cs_ranked(p_win boolean, p_draw boolean, p_k int, p_d int, p_vs_bots boolean) returns json language plpgsql security definer set search_path = public as $$
-- declare me uuid := auth.uid(); r cs_profiles%rowtype; dl int; t int; pay int := 0; i int;
-- begin
--   if me is null then raise exception 'sign in first'; end if;
--   select * into r from cs_profiles where id = me for update;
--   if r.ranked_last is not null and r.ranked_last > now() - interval '150 seconds' then raise exception 'One ranked result every few minutes'; end if;
--   dl := case when p_draw then 0 when p_win then 25 else -20 end + greatest(-5, least(5, coalesce(p_k, 0) - coalesce(p_d, 0)));
--   if p_draw then dl := 0; end if;
--   if p_win and dl < 10 then dl := 10; end if;                 -- a win always gains
--   if not p_win and not p_draw and dl > -8 then dl := -8; end if;  -- a loss always costs a little
--   if p_vs_bots and dl > 0 then dl := dl / 2; end if;
--   if r.ranked_n < 5 then dl := dl * 2; end if;
--   r.rr := greatest(0, r.rr + dl); t := cs_rank_tier(r.rr);
--   if t > r.ranked_best then for i in r.ranked_best + 1 .. t loop pay := pay + 300 * i; end loop; end if;
--   if p_win then pay := pay + 50; end if;
--   update cs_profiles set rr = r.rr, ranked_n = ranked_n + 1, ranked_w = ranked_w + (case when p_win then 1 else 0 end), ranked_best = greatest(ranked_best, t),
--     ranked_last = now(), coins = coins + pay where id = me returning coins into r.coins;
--   return json_build_object('rr', r.rr, 'delta', dl, 'tier', t, 'up', t > r.ranked_best, 'pay', pay, 'coins', r.coins, 'n', r.ranked_n + 1);
-- end $$;
-- revoke all on function cs_ranked(boolean, boolean, int, int, boolean) from public, anon;
-- grant execute on function cs_ranked(boolean, boolean, int, int, boolean) to authenticated;
-- create or replace function cs_tour_add(p_win boolean, p_draw boolean, p_k int) returns int language plpgsql security definer set search_path = public as $$
-- declare me uuid := auth.uid(); w int := floor(extract(epoch from now()) / 604800)::int; add int; tot int;
-- begin
--   if me is null then raise exception 'sign in first'; end if;
--   add := (case when p_win then 3 when p_draw then 1 else 0 end) + least(greatest(coalesce(p_k, 0), 0), 60) / 5;
--   insert into cs_tour (week, uid, pts) values (w, me, add) on conflict (week, uid) do update set pts = cs_tour.pts + add returning pts into tot;
--   return tot;
-- end $$;
-- create or replace function cs_tradeup(p_uids text[]) returns json language plpgsql security definer set search_path = public as $$
-- declare me uuid := auth.uid(); n int; t int; tiers int; crates text[]; c text; pick text; fl real; isst boolean; u text; sd int;
-- begin
--   if me is null then raise exception 'sign in first'; end if;
--   if coalesce(array_length(p_uids, 1), 0) <> 10 or (select count(distinct x) from unnest(p_uids) x) <> 10 then raise exception 'Pick exactly 10 different skins'; end if;
--   select count(*), min(k.tier), count(distinct k.tier), array_agg(k.crate), avg(i.float), bool_and(i.st) into n, t, tiers, crates, fl, isst
--     from cs_items i join cs_catalog k on k.def = i.def
--     where i.uid = any(p_uids) and i.owner = me and k.kind = 'skin' and k.crate not in ('pass', 'pass2', 'promo')
--       and not exists (select 1 from cs_listings l where l.uid = i.uid);
--   if n <> 10 then raise exception 'All 10 must be your own case skins, not listed on the market'; end if;
--   if tiers <> 1 then raise exception 'All 10 must be the same grade'; end if;
--   c := crates[1 + floor(random() * 10)::int];   -- each input's case is one ticket
--   select def into pick from cs_catalog where crate = c and tier = t + 1 and kind = 'skin' order by random() limit 1;
--   if pick is null then select def into pick from cs_catalog where crate = any(crates) and tier = t + 1 and kind = 'skin' order by random() limit 1; end if;
--   if pick is null then raise exception 'Nothing higher to trade up into from these cases'; end if;
--   delete from cs_items where uid = any(p_uids) and owner = me;
--   u := md5(random()::text || clock_timestamp()::text || me::text); sd := floor(random() * 1000);
--   insert into cs_items (uid, owner, def, float, st, seed) values (u, me, pick, fl, coalesce(isst, false), sd);
--   insert into cs_log (actor, action, detail) values (me, 'tradeup', json_build_object('in', p_uids, 'out', pick)::jsonb);
--   return json_build_object('uid', u, 'def', pick, 'float', fl, 'st', coalesce(isst, false), 'seed', sd);
-- end $$;
-- revoke all on function cs_tradeup(text[]) from public, anon;
-- grant execute on function cs_tradeup(text[]) to authenticated;
-- create or replace function cs_sticker_apply(p_item text, p_sticker text) returns jsonb language plpgsql security definer set search_path = public as $$
-- declare me uuid := auth.uid(); sd text; cur jsonb;
-- begin
--   if me is null then raise exception 'sign in first'; end if;
--   select i.def into sd from cs_items i join cs_catalog k on k.def = i.def where i.uid = p_sticker and i.owner = me and k.kind = 'sticker' and not exists (select 1 from cs_listings l where l.uid = i.uid);
--   if sd is null then raise exception 'That sticker isn''t yours (or it''s on the market)'; end if;
--   select i.stk into cur from cs_items i join cs_catalog k on k.def = i.def where i.uid = p_item and i.owner = me and k.kind = 'skin' for update;
--   if cur is null then raise exception 'Pick one of your weapon skins'; end if;
--   if jsonb_array_length(cur) >= 4 then raise exception 'That skin already has 4 stickers'; end if;
--   cur := cur || jsonb_build_array(jsonb_build_object('d', sd, 'w', 0));
--   update cs_items set stk = cur where uid = p_item; delete from cs_items where uid = p_sticker;
--   return cur;
-- end $$;
-- create or replace function cs_ai_restock() returns void language plpgsql security definer set search_path = public as $$
-- declare last timestamptz; need int; t int; pick text; kd text; fl real; sd int; sst boolean;
-- begin
--   select m.at into last from cs_meta m where m.k = 'ai_restock' for update;
--   if last is not null and last > now() - interval '30 minutes' then return; end if;
--   insert into cs_meta (k, at) values ('ai_restock', now()) on conflict (k) do update set at = now();
--   delete from cs_ai_listings where created < now() - interval '36 hours';
--   update cs_ai_listings a set price = cs_ai_price(a.def, a.float, a.st, a.seed) where a.id > 0;   -- (Supabase refuses an update without a where)   -- reprice with the latest sales
--   select 90 - count(*) into need from cs_ai_listings;
--   for i in 1 .. greatest(need, 0) loop
--     t := case when random() < 0.40 then 0 when random() < 0.55 then 1 when random() < 0.6 then 2 when random() < 0.65 then 3 when random() < 0.7 then 4 when random() < 0.5 then 5 else 6 end;
--     select def, kind into pick, kd from cs_catalog where tier = t and crate <> 'pass' order by random() limit 1;
--     if pick is null then continue; end if;
--     fl := case when kd in ('agent', 'emote') then 0 else power(random(), 1.6) end; sst := kd in ('skin', 'knife') and random() < 0.08; sd := floor(random() * 1000);
--     insert into cs_ai_listings (def, float, st, seed, price) values (pick, fl, sst, sd, cs_ai_price(pick, fl, sst, sd));
--   end loop;
-- end $$;
-- alter table cs_profiles drop column if exists econ_last_match;
-- alter table cs_profiles drop column if exists econ_last_tour;
-- alter table cs_profiles drop column if exists econ_day;
-- alter table cs_profiles drop column if exists econ_xp_today;
-- alter table cs_profiles drop column if exists econ_rwin_today;
-- commit;
