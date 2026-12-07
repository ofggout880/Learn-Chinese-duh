-- ============================================================================
-- Carnet HSK — Schéma Supabase Durci (V2) pour Matthieu & Agathe
-- Idempotent : exécutable directement dans Supabase -> SQL Editor -> Run
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Tables protégées (RLS activé + aucune policy publique directe)
create table if not exists public.app_sync_secret (
  id integer primary key default 1 check (id = 1),
  secret_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.app_sync_secret
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.learner_progress (
  profile_id text primary key check (profile_id in ('matthieu', 'agathe')),
  state_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.sync_rate_limit (
  id integer primary key default 1 check (id = 1),
  failed_count integer not null default 0,
  window_started_at timestamptz not null default now(),
  locked_until timestamptz
);

insert into public.sync_rate_limit (id, failed_count, window_started_at, locked_until)
values (1, 0, now(), null)
on conflict (id) do nothing;

-- Verrouillage total : aucune requête REST directe possible sur les tables
alter table public.app_sync_secret enable row level security;
alter table public.learner_progress enable row level security;
alter table public.sync_rate_limit enable row level security;

-- Suppression de l'ancienne fonction d'auto-initialisation publique (V1)
drop function if exists public._verify_or_init_sync_secret(text);

-- 2. Fonction d'administration PRIVÉE (exécutable uniquement dans SQL Editor / service_role)
create or replace function public.admin_set_sync_secret(p_new_secret text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_trimmed text := trim(coalesce(p_new_secret, ''));
begin
  if length(v_trimmed) < 8 or length(v_trimmed) > 128 then
    raise exception 'Le mot de passe doit contenir entre 8 et 128 caractères.';
  end if;

  insert into public.app_sync_secret (id, secret_hash, updated_at)
  values (1, extensions.crypt(v_trimmed, extensions.gen_salt('bf', 10)), now())
  on conflict (id)
  do update set secret_hash = excluded.secret_hash, updated_at = now();

  update public.sync_rate_limit
  set failed_count = 0, window_started_at = now(), locked_until = null
  where id = 1;
end;
$$;

-- 3. Vérification du mot de passe avec anti-bruteforce persistant (sans RAISE EXCEPTION)
create or replace function public._check_secret_with_rate_limit(p_secret text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_rl public.sync_rate_limit%rowtype;
  v_hash text;
  v_now timestamptz := now();
begin
  select * into v_rl from public.sync_rate_limit where id = 1 for update;

  if v_rl.locked_until is not null and v_rl.locked_until > v_now then
    return 'RATE_LIMITED';
  end if;

  select secret_hash into v_hash from public.app_sync_secret where id = 1;
  if v_hash is null then
    return 'SECRET_NOT_INITIALIZED';
  end if;

  if p_secret is null or length(p_secret) < 4 or length(p_secret) > 128
     or v_hash <> extensions.crypt(p_secret, v_hash) then
    if v_rl.window_started_at < v_now - interval '10 minutes' then
      update public.sync_rate_limit
      set failed_count = 1, window_started_at = v_now, locked_until = null
      where id = 1;
    else
      update public.sync_rate_limit
      set failed_count = v_rl.failed_count + 1,
          locked_until = case
            when v_rl.failed_count + 1 >= 5 then v_now + interval '15 minutes'
            else null
          end
      where id = 1;
    end if;
    return 'INVALID_SECRET';
  end if;

  if v_rl.failed_count > 0 or v_rl.locked_until is not null then
    update public.sync_rate_limit
    set failed_count = 0, window_started_at = v_now, locked_until = null
    where id = 1;
  end if;

  return 'OK';
end;
$$;

-- 4. Pare-feu de validation stricte du JSONB (anti-bombe JSON et anti-pollution)
create or replace function public._validate_progress_json(p_profile_id text, p_state jsonb)
returns boolean
language plpgsql
immutable
as $$
declare
  v_k text;
  v_val jsonb;
  v_count integer;
  v_allowed_top text[] := array[
    'profileId', 'words', 'charOverrides', 'notes',
    'sessionsCompleted', 'totalAnswers', 'totalCorrect', 'lastActiveAt'
  ];
begin
  if p_state is null or jsonb_typeof(p_state) <> 'object' then
    return false;
  end if;

  -- Plafond strict : 512 Ko max par profil (total base ~1 Mo max sur 500 Mo gratuits)
  if pg_column_size(p_state) > 524288 then
    return false;
  end if;

  -- Vérifier les clés racine autorisées
  for v_k in select jsonb_object_keys(p_state) loop
    if not (v_k = any(v_allowed_top)) then
      return false;
    end if;
  end loop;

  if p_state ? 'profileId' and (p_state->>'profileId') <> p_profile_id then
    return false;
  end if;

  if p_state ? 'words' then
    if jsonb_typeof(p_state->'words') <> 'object' then
      return false;
    end if;
    select count(*) into v_count from jsonb_object_keys(p_state->'words');
    if v_count > 1050 then
      return false;
    end if;
    for v_k, v_val in select key, value from jsonb_each(p_state->'words') loop
      if v_k !~ '^[0-9]{1,4}$' or (v_k::integer < 1 or v_k::integer > 1000) then
        return false;
      end if;
      if jsonb_typeof(v_val) <> 'object' then
        return false;
      end if;
      if not (v_val ? 'status') or jsonb_typeof(v_val->'status') <> 'number' then
        return false;
      end if;
      if (v_val->>'status')::numeric not in (0, 1, 2, 3) then
        return false;
      end if;
    end loop;
  end if;

  if p_state ? 'charOverrides' then
    if jsonb_typeof(p_state->'charOverrides') <> 'object' then
      return false;
    end if;
    select count(*) into v_count from jsonb_object_keys(p_state->'charOverrides');
    if v_count > 700 then
      return false;
    end if;
    for v_k, v_val in select key, value from jsonb_each(p_state->'charOverrides') loop
      if char_length(v_k) <> 1 or jsonb_typeof(v_val) <> 'object' then
        return false;
      end if;
      if not (v_val ? 'status') or jsonb_typeof(v_val->'status') <> 'number' then
        return false;
      end if;
      if (v_val->>'status')::numeric not in (0, 1, 2, 3) then
        return false;
      end if;
    end loop;
  end if;

  if p_state ? 'notes' then
    if jsonb_typeof(p_state->'notes') <> 'object' then
      return false;
    end if;
    select count(*) into v_count from jsonb_object_keys(p_state->'notes');
    if v_count > 200 then
      return false;
    end if;
    for v_k, v_val in select key, value from jsonb_each(p_state->'notes') loop
      if v_k !~ '^[a-zA-Z0-9_-]{1,48}$' or jsonb_typeof(v_val) <> 'object' then
        return false;
      end if;
      if not (v_val ? 'title') or jsonb_typeof(v_val->'title') <> 'string' or char_length(v_val->>'title') > 120 then
        return false;
      end if;
      if not (v_val ? 'content') or jsonb_typeof(v_val->'content') <> 'string' or char_length(v_val->>'content') > 12000 then
        return false;
      end if;
      if not (v_val ? 'updatedAt') or jsonb_typeof(v_val->'updatedAt') <> 'number' or (v_val->>'updatedAt')::numeric < 0 then
        return false;
      end if;
    end loop;
  end if;

  if p_state ? 'sessionsCompleted' and (jsonb_typeof(p_state->'sessionsCompleted') <> 'number' or (p_state->>'sessionsCompleted')::numeric < 0) then
    return false;
  end if;
  if p_state ? 'totalAnswers' and (jsonb_typeof(p_state->'totalAnswers') <> 'number' or (p_state->>'totalAnswers')::numeric < 0) then
    return false;
  end if;
  if p_state ? 'totalCorrect' and (jsonb_typeof(p_state->'totalCorrect') <> 'number' or (p_state->>'totalCorrect')::numeric < 0) then
    return false;
  end if;
  if p_state ? 'lastActiveAt' and (jsonb_typeof(p_state->'lastActiveAt') <> 'number' or (p_state->>'lastActiveAt')::numeric < 0) then
    return false;
  end if;

  return true;
end;
$$;

-- 5. Remplacement propre des RPC publiques (retour jsonb uniforme)
drop function if exists public.pull_learner_progress(text, text);
drop function if exists public.push_learner_progress(text, text, jsonb);

create or replace function public.pull_learner_progress(p_secret text, p_profile_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_auth text;
  v_row public.learner_progress%rowtype;
begin
  v_auth := public._check_secret_with_rate_limit(p_secret);
  if v_auth <> 'OK' then
    return jsonb_build_object('ok', false, 'code', v_auth);
  end if;

  if p_profile_id not in ('matthieu', 'agathe') then
    return jsonb_build_object('ok', false, 'code', 'INVALID_PROFILE');
  end if;

  select * into v_row from public.learner_progress where profile_id = p_profile_id;

  if not found then
    return jsonb_build_object('ok', true, 'state_json', '{}'::jsonb, 'updated_at', null);
  end if;

  return jsonb_build_object('ok', true, 'state_json', v_row.state_json, 'updated_at', v_row.updated_at);
end;
$$;

create or replace function public.push_learner_progress(p_secret text, p_profile_id text, p_state jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_auth text;
  v_now timestamptz := now();
begin
  v_auth := public._check_secret_with_rate_limit(p_secret);
  if v_auth <> 'OK' then
    return jsonb_build_object('ok', false, 'code', v_auth);
  end if;

  if p_profile_id not in ('matthieu', 'agathe') then
    return jsonb_build_object('ok', false, 'code', 'INVALID_PROFILE');
  end if;

  if not public._validate_progress_json(p_profile_id, p_state) then
    return jsonb_build_object('ok', false, 'code', 'INVALID_PAYLOAD');
  end if;

  insert into public.learner_progress (profile_id, state_json, updated_at)
  values (p_profile_id, p_state, v_now)
  on conflict (profile_id)
  do update set state_json = excluded.state_json, updated_at = excluded.updated_at;

  return jsonb_build_object('ok', true, 'updated_at', v_now);
end;
$$;

-- 6. Principe du moindre privilège sur tout le schéma public
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

alter default privileges in schema public revoke all on tables from public, anon, authenticated;
alter default privileges in schema public revoke all on functions from public, anon, authenticated;

grant execute on function public.pull_learner_progress(text, text) to anon, authenticated;
grant execute on function public.push_learner_progress(text, text, jsonb) to anon, authenticated;

-- 7. À EXÉCUTER UNE SEULE FOIS DANS SUPABASE SQL EDITOR (décommentez et remplacez par votre mot de passe) :
-- select public.admin_set_sync_secret('VOTRE_MOT_DE_PASSE_SECRET_8_CAR_MIN');
