#!/bin/bash
# Checks drafts/economy-server-change.sql in a THROWAWAY local PostgreSQL (never the game's database): loads kysgo/supabase.sql
# into two fresh databases with a small stand-in for Supabase's auth schema, applies the draft to one, and plays each exploit
# against both. Then applies the draft's rollback and checks every function is back exactly as supabase.sql has it.
#   tools/econ/pgtest.sh <repo root> <psql connection args, e.g. "-h /tmp/econpg -p 54329 -U postgres">
set -u
ROOT=$(cd "${1:-.}" && pwd); shift; PG="$*"
q() { psql $PG -d "$1" -v ON_ERROR_STOP=1 -qAt -c "$2" 2>&1; }
as() { psql $PG -d "$1" -qAt -c "set role authenticated; set request.jwt.claim.sub = '$2'; $3" 2>&1 | tail -1; }
A=00000000-0000-4000-8000-00000000000a; B=00000000-0000-4000-8000-00000000000b
STUB="create schema auth; create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}', created_at timestamptz default now(), email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as \$\$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid \$\$;
create function auth.jwt() returns jsonb language sql stable as \$\$ select '{}'::jsonb \$\$;
create schema storage; create table storage.buckets (id text primary key, name text, public boolean); create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;"
for r in anon authenticated service_role; do psql $PG -qAt -c "create role $r nologin" >/dev/null 2>&1; done   # (cluster-wide: made once)
fresh() { psql $PG -qAt -c "drop database if exists $1" >/dev/null 2>&1; psql $PG -qAt -c "create database $1" >/dev/null
  psql $PG -d $1 -qAt -c "$STUB" >/dev/null 2>&1; psql $PG -d $1 -q -f "$ROOT/kysgo/supabase.sql" >/dev/null 2>&1
  q $1 "insert into auth.users (id, email) values ('$A', 'a@test.invalid'), ('$B', 'b@test.invalid')" >/dev/null
  as $1 $A "select cs_profile('Alpha')" >/dev/null; as $1 $B "select cs_profile('Bravo')" >/dev/null
  q $1 "insert into cs_friends (a, b, state) select '$A', '$B', 'accepted' where to_regclass('cs_friends') is not null" >/dev/null 2>&1; }
fresh econ_ref; fresh econ_before; fresh econ_after
if ! psql $PG -d econ_after -v ON_ERROR_STOP=1 -q -f "$ROOT/drafts/economy-server-change.sql" >/tmp/econ_apply.log 2>&1; then echo "DRAFT FAILED TO APPLY"; cat /tmp/econ_apply.log; exit 1; fi
echo "draft applied cleanly to econ_after"
for D in econ_before econ_after; do
  echo "== $D"
  # E1: 150 quick 'match' reports with the most XP allowed
  for i in $(seq 150); do as $D $A "select cs_reward('match', 600, 2000, '{}')" >/dev/null; done
  echo "E1 150 instant match reports: $(q $D "select 'level ' || (floor(sqrt(xp / 100.0)) + 1) || ', xp ' || xp || ', coins ' || coins from cs_profiles where id = '$A'")"
  q $D "update cs_profiles set coins = 0, xp = 0, earned_today = 0, season_xp = 0 where id = '$A'" >/dev/null
  # honest play: a report, then another 61 s later
  BACK="update cs_profiles set econ_last_match = now() - interval '61 seconds' where id = '$A' and exists (select 1 from information_schema.columns where column_name = 'econ_last_match')"
  q $D "$BACK" >/dev/null; g1=$(as $D $A "select (cs_reward('match', 300, 500, '{}')->>'granted')"); q $D "$BACK" >/dev/null; g2=$(as $D $A "select (cs_reward('match', 300, 500, '{}')->>'granted')")
  echo "honest: two matches a minute apart (300 coins, 500 XP each) pay $g1 + $g2, coins now $(q $D "select coins from cs_profiles where id = '$A'") (with its 3 level-ups: 1200)"
  # E3: 200 sticker capsules opened and sold straight back
  q $D "update cs_profiles set coins = 30000 where id = '$A'" >/dev/null
  for i in $(seq 200); do as $D $A "select cs_open_crate_pooled('stickers')" >/dev/null; done
  for u in $(q $D "select uid from cs_items where owner = '$A'"); do as $D $A "select cs_sell('$u')" >/dev/null; done
  echo "E3 200 sticker capsules (30,000 coins) opened and sold straight back: $(q $D "select coins || ' coins back (' || round(coins / 300.0) || '%)' from cs_profiles where id = '$A'")"
  # E5: 10 ranked wins reported with no match behind them (the 150 s wait skipped by moving the clock on the row)
  q $D "update cs_profiles set coins = 0, rr = 99999, ranked_best = cs_rank_tier(99999) where id = '$A'" >/dev/null   # rank-ups already paid: only the win's coins count
  for i in $(seq 10); do q $D "update cs_profiles set ranked_last = now() - interval '200 seconds', econ_last_match = null where id = '$A'" >/dev/null 2>&1 || q $D "update cs_profiles set ranked_last = now() - interval '200 seconds' where id = '$A'" >/dev/null; as $D $A "select cs_ranked(true, false, 20, 0, false)" >/dev/null; done
  echo "E5 10 ranked wins with no match: coins paid $(q $D "select coins from cs_profiles where id = '$A'")"
  # E6: 40 tournament reports in a row
  for i in $(seq 40); do as $D $A "select cs_tour_add(true, false, 60)" >/dev/null; done
  echo "E6 40 instant tournament reports: points $(q $D "select coalesce(sum(pts), 0) from cs_tour where uid = '$A'")"
  # E8: the same 10 skins traded up twice at the same moment
  q $D "delete from cs_items where owner = '$A'; insert into cs_items (uid, owner, def, float, st, seed) select 'tu' || g, '$A', (select def from cs_catalog where crate = 'sand' and kind = 'skin' and tier = 0 limit 1), 0.2, false, 1 from generate_series(1, 10) g" >/dev/null
  U="array['tu1','tu2','tu3','tu4','tu5','tu6','tu7','tu8','tu9','tu10']"
  (psql $PG -d $D -qAt -c "set role authenticated; set request.jwt.claim.sub = '$A'; begin; select cs_tradeup($U) is not null; select pg_sleep(1.5); commit;" >/dev/null 2>&1 &)
  sleep 0.5; as $D $A "select cs_tradeup($U) is not null" >/dev/null; sleep 1.5
  echo "E8 two trade-ups of the same 10 skins at once: items made $(q $D "select count(*) from cs_items where owner = '$A'") (honest: 1)"
  # E10: one sticker put on two skins at the same moment
  q $D "delete from cs_items where owner = '$A'; insert into cs_items (uid, owner, def, float, st, seed) values ('sk1', '$A', (select def from cs_catalog where kind = 'skin' limit 1), 0.2, false, 1), ('sk2', '$A', (select def from cs_catalog where kind = 'skin' limit 1), 0.2, false, 1), ('st1', '$A', (select def from cs_catalog where kind = 'sticker' limit 1), 0, false, 1)" >/dev/null
  (psql $PG -d $D -qAt -c "set role authenticated; set request.jwt.claim.sub = '$A'; begin; select cs_sticker_apply('sk1', 'st1') is not null; select pg_sleep(1.5); commit;" >/dev/null 2>&1 &)
  sleep 0.5; as $D $A "select cs_sticker_apply('sk2', 'st1') is not null" >/dev/null; sleep 1.5
  echo "E10 one sticker applied to two skins at once: stickers on skins $(q $D "select sum(jsonb_array_length(stk)) from cs_items where owner = '$A'") (honest: 1)"
  # E12: the House restocked 15 times
  n=0; for i in $(seq 15); do q $D "delete from cs_ai_listings; delete from cs_meta where k = 'ai_restock'" >/dev/null; q $D "select cs_ai_restock()" >/dev/null; n=$((n + $(q $D "select count(*) from cs_ai_listings a join cs_catalog c on c.def = a.def where c.crate in ('pass2', 'promo')"))); done
  echo "E12 House stock of Season 2 / promo items over 15 restocks: $n"
  # the sticker sell value against what the game shows (skins.js: half value)
  echo "sticker value (Rare, float 0.5): $(q $D "select cs_value((select def from cs_catalog where kind = 'sticker' and tier = 2 limit 1), 0.5, false)") (game shows 100)"
done
# rollback: every function back as supabase.sql has it
sed -n '/^-- ===== ROLLBACK/,$p' "$ROOT/drafts/economy-server-change.sql" | grep '^-- ' | sed 's/^-- //' | grep -v '^=====\|^It puts back' > /tmp/econ_rollback.sql
psql $PG -d econ_after -v ON_ERROR_STOP=1 -q -f /tmp/econ_rollback.sql >/tmp/econ_rb.log 2>&1 || { echo "ROLLBACK FAILED"; cat /tmp/econ_rb.log; }
SIG="select string_agg(p.proname || ':' || md5(pg_get_functiondef(p.oid)), ',' order by p.proname, md5(pg_get_functiondef(p.oid))) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'"
COLS="select string_agg(column_name, ',' order by column_name) from information_schema.columns where table_name = 'cs_profiles'"
[ "$(q econ_after "$SIG")" = "$(q econ_ref "$SIG")" ] && echo "rollback: every public function identical to a fresh supabase.sql" || echo "rollback: FUNCTIONS DIFFER"
[ "$(q econ_after "$COLS")" = "$(q econ_ref "$COLS")" ] && echo "rollback: cs_profiles columns identical" || echo "rollback: COLUMNS DIFFER"
