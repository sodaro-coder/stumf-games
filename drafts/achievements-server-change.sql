-- DRAFT: achievements on the server. NOT APPLIED: needs the owner's yes. Nobody has run this against any database.
--
-- What it does, in five plain lines:
--   1. Puts the list of achievements and their coin values in a table on the server (cs_ach_defs); the browser never sends a value.
--   2. Adds the 58 new ids (57 proposed + the hidden hole, 'hideout') at 0 coins: they are saved on the account and pay nothing.
--   3. Keeps the 16 old ids, their coin amounts and everything players already earned (cs_profiles.achievements is not rewritten).
--   4. Slows the open hole down: 10 new achievements a minute and 40 a day per account, and at most 1,500 achievement coins a day;
--      coins over the day's cap are not lost, they are held and paid on a later day (see cs_ach_claims).
--   5. Replaces one function, cs_achieve(text), with the same name, argument and answer, so today's game keeps working unchanged.
--
-- What it deliberately does NOT do:
--   - It does not check HOW an achievement was earned. The server has no game state, so a cheat can still ask for any id on the list,
--     once per account: the 16 old ones are still worth 7,650 coins in total per account, now over six days instead of one second.
--   - It pays no coins for any new id (question 1 of the proposal is the owner's: to pay one, change its number in the insert below;
--     every coin added there widens the same hole).
--   - It touches no other function, no existing table, column or policy, nothing about payment, top-up, wallets, admin or sign-in.
--   - It changes no game file. The game does not send the new ids yet: the ids below are PROVISIONAL (the proposal has names only),
--     so whoever builds the achievements must use exactly these ids, or this list must be edited to match before it is run.
--
-- What real verification would need (not in this draft): match results that come from the server, not the browser. Today every
-- number the server has (cs_reward, cs_daily, ranked results) is reported by the player's own browser, capped but unchecked. To pay
-- coins safely the server would have to see the match itself: a host-signed result that the other players in the room confirm, or a
-- small server that replays the kill/bomb/round events, with achievements granted from those events inside the database, never by
-- a call from the browser. Until then, coins for achievements are an honour system with a speed limit.
--
-- Three things for the builder to know (no change made here):
--   - backend.js marks an id as earned on the device even when this call fails, and never asks again from that device. With the
--     limits below an honest player should never hit one, but a one-line change there (leave the id un-got when the call throws)
--     would make a refused claim retry later. backend.js is outside this draft: that change also needs the owner's yes.
--   - The account's list is cs_profiles.achievements, which a signed-in player can already read (own row). "Follows the account"
--     on a new device is a merge of that list into the local one at sign-in, not another function.
--   - Held coins are paid on the account's next cs_achieve call on a later day (any id, earned or not).
--
-- Safe to run again (it re-creates the same things). Rollback is at the bottom, commented out.

begin;

-- the allow-list: every id the server accepts and what it pays. No policy on purpose: only cs_achieve reads it.
create table if not exists cs_ach_defs (id text primary key, coins int not null default 0 check (coins >= 0));
-- one row per achievement an account earns after this change: when, what it pays, and when it was paid (null = held by the day's cap, or pays nothing)
create table if not exists cs_ach_claims (uid uuid not null references auth.users on delete cascade, id text not null references cs_ach_defs, coins int not null default 0,
  at timestamptz not null default now(), paid_at timestamptz, primary key (uid, id));
alter table cs_ach_defs enable row level security; alter table cs_ach_claims enable row level security;
revoke all on cs_ach_defs, cs_ach_claims from public, anon, authenticated;

-- the 16 that exist today: same ids, same coins as the old function's pay table
insert into cs_ach_defs (id, coins) values ('first_blood',100),('ace',500),('hs_100',400),('k_500',600),('k_2000',1500),('win_10',300),('win_100',1200),('mvp_25',400),
  ('zed_10',500),('arms_win',300),('dm_win',200),('kz_done',300),('retake_5',250),('ranked_5',300),('clutch',400),('knife_10',400)
  on conflict (id) do update set coins = excluded.coins;
-- the 58 new ones: recorded, never paid (order follows achievements-proposal.md)
insert into cs_ach_defs (id, coins) values
  -- gunplay (10)
  ('scout_hop',0),('awp_double',0),('deagle_far',0),('wall_hs',0),('smoke_kill',0),('blind_kill',0),('pistol_vs_awp',0),('zeus_rich',0),('knife_sniper',0),('prone_mg3',0),
  -- bomb, rounds and money (8)
  ('defuse_close',0),('defuse_bold',0),('kill_defuser',0),('own_bomb',0),('retake_solo',0),('eco_win',0),('rich_loss',0),('comeback_03',0),
  -- grenades and gadgets (5)
  ('he_triple',0),('he_self',0),('he_close',0),('decoy_kill',0),('douse_fire',0),
  -- breakables and props (4)
  ('glass_kill',0),('crate_kill',0),('can_50m',0),('break_all',0),
  -- secrets (4): 'hideout' is the hidden hole, the one id the game already has
  ('hideout',0),('ducks_3',0),('goat_emote',0),('own_map_loss',0),
  -- fails and showing off (7)
  ('emote_death',0),('inspect_death',0),('spray_kill',0),('lava_death',0),('first_death_5s',0),('win_0k',0),('mvp_0k',0),
  -- other modes (8)
  ('dm_streak_6',0),('dm_all_kinds',0),('arms_deathless',0),('arms_demote_win',0),('zed_knife_wave',0),('zed_6_nobuy',0),('kz_nofall',0),('kz_par',0),
  -- story (12): named by slot, final names come from the script
  ('story_ch1',0),('story_end',0),('story_all_hard',0),('story_no_downs',0),('story_stealth_4',0),('story_puzzle_clean',0),('story_heal_3',0),('story_focus_4',0),
  ('story_gas_3',0),('boss_face',0),('boss_no_beam',0),('story_all_four',0)
  on conflict (id) do update set coins = excluded.coins;

-- an achievement is recorded once per account; the list, the payouts and the limits live here, not in the client.
-- Same call and same answer as before ({granted, coins}), plus 'owed' (coins the day's cap is holding) and 'settled' (held coins paid by this call).
create or replace function cs_achieve(p_id text) returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); pay int; c int; have text[]; n_min int; n_day int; paid_day int; settled int := 0; give int := 0; owed int; o record;
  per_min constant int := 10;      -- an honest match can unlock a handful at once and the game sends them back to back
  per_day constant int := 40;
  coins_day constant int := 1500;  -- the biggest single payout (k_2000), so no achievement is ever unpayable
begin
  if me is null then raise exception 'sign in first'; end if;
  select coins into pay from cs_ach_defs where id = p_id;
  if not found then raise exception 'unknown achievement'; end if;
  select achievements, coins into have, c from cs_profiles where id = me for update;   -- the row lock makes one account's calls take turns
  if not found then return json_build_object('granted', 0, 'coins', null); end if;
  -- coins an earlier cap held back are paid first, oldest first, inside today's cap
  select coalesce(sum(coins), 0) into paid_day from cs_ach_claims where uid = me and paid_at > now() - interval '1 day';
  for o in select id, coins from cs_ach_claims where uid = me and paid_at is null and coins > 0 order by at loop
    continue when paid_day + o.coins > coins_day;
    update cs_ach_claims set paid_at = now() where uid = me and id = o.id;
    paid_day := paid_day + o.coins; settled := settled + o.coins;
  end loop;
  if p_id = any(have) or exists (select 1 from cs_ach_claims where uid = me and id = p_id) then   -- already earned: never twice
    if settled > 0 then update cs_profiles set coins = coins + settled where id = me returning coins into c; end if;
    select coalesce(sum(coins), 0) into owed from cs_ach_claims where uid = me and paid_at is null and coins > 0;
    return json_build_object('granted', 0, 'coins', c, 'owed', owed, 'settled', settled);
  end if;
  select count(*) filter (where at > now() - interval '1 minute'), count(*) into n_min, n_day from cs_ach_claims where uid = me and at > now() - interval '1 day';
  if n_min >= per_min then raise exception 'Too many achievements at once: try again in a minute'; end if;
  if n_day >= per_day then raise exception 'That is every achievement for today: try again tomorrow'; end if;
  if pay > 0 and paid_day + pay <= coins_day then give := pay; end if;   -- over the cap: recorded now, paid on a later day
  insert into cs_ach_claims (uid, id, coins, paid_at) values (me, p_id, pay, case when give > 0 then now() end);
  update cs_profiles set achievements = array_append(achievements, p_id), coins = coins + give + settled where id = me returning coins into c;
  select coalesce(sum(coins), 0) into owed from cs_ach_claims where uid = me and paid_at is null and coins > 0;
  return json_build_object('granted', give, 'coins', c, 'owed', owed, 'settled', settled);
end $$;
-- same rights as before (signed-in players only), restated for this one function so a re-run cannot widen them
revoke all on function cs_achieve(text) from public, anon;
grant execute on function cs_achieve(text) to authenticated;

commit;

-- ---- ROLLBACK (run only to undo the above; remove the leading "-- " from each line below) ------------------------------------
-- It puts back the function exactly as it is in supabase.sql today and drops the two new tables. Ids players earned stay in
-- cs_profiles.achievements and do no harm (the old function ignores ids it does not know). The first statement pays out any coins
-- the day's cap was still holding, so nobody loses coins they were owed; skip it to drop them instead.
-- begin;
-- update cs_profiles p set coins = p.coins + o.s from (select uid, sum(coins) as s from cs_ach_claims where paid_at is null and coins > 0 group by uid) o where p.id = o.uid;
-- create or replace function cs_achieve(p_id text) returns json language plpgsql security definer set search_path = public as $$
-- declare me uuid := auth.uid(); pay int; c int;
-- begin
--   if me is null then raise exception 'sign in first'; end if;
--   pay := case p_id when 'first_blood' then 100 when 'ace' then 500 when 'hs_100' then 400 when 'k_500' then 600 when 'k_2000' then 1500
--     when 'win_10' then 300 when 'win_100' then 1200 when 'mvp_25' then 400 when 'zed_10' then 500 when 'arms_win' then 300 when 'dm_win' then 200
--     when 'kz_done' then 300 when 'retake_5' then 250 when 'ranked_5' then 300 when 'clutch' then 400 when 'knife_10' then 400 else 0 end;
--   if pay = 0 then raise exception 'unknown achievement'; end if;
--   update cs_profiles set achievements = array_append(achievements, p_id), coins = coins + pay where id = me and not (p_id = any(achievements)) returning coins into c;
--   return json_build_object('granted', case when c is null then 0 else pay end, 'coins', c);
-- end $$;
-- revoke all on function cs_achieve(text) from public, anon;
-- grant execute on function cs_achieve(text) to authenticated;
-- drop table if exists cs_ach_claims;
-- drop table if exists cs_ach_defs;
-- commit;
