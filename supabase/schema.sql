-- ============================================================================
-- Carnet HSK — Schéma Supabase (Gratuit) pour Matthieu & Agathe
-- À coller dans Supabase -> SQL Editor -> New query -> Run
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Table contenant le hash bcrypt du mot de passe commun (protégée par RLS)
create table if not exists public.app_sync_secret (
  id integer primary key default 1 check (id = 1),
  secret_hash text not null,
  created_at timestamptz not null default now()
);

-- 2. Table stockant l'état JSON complet de chaque apprenant
create table if not exists public.learner_progress (
  profile_id text primary key check (profile_id in ('matthieu', 'agathe')),
  state_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Activer RLS sans aucune policy publique directe : personne ne peut lire/écrire via REST direct
alter table public.app_sync_secret enable row level security;
alter table public.learner_progress enable row level security;

-- 3. Fonction interne de vérification (ou d'initialisation au tout premier usage)
create or replace function public._verify_or_init_sync_secret(p_secret text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_hash text;
begin
  if p_secret is null or length(trim(p_secret)) < 4 then
    raise exception 'INVALID_SECRET';
  end if;

  select secret_hash into v_hash from public.app_sync_secret where id = 1;

  if v_hash is null then
    insert into public.app_sync_secret (id, secret_hash)
    values (1, extensions.crypt(p_secret, extensions.gen_salt('bf')));
  elsif v_hash <> extensions.crypt(p_secret, v_hash) then
    raise exception 'INVALID_SECRET';
  end if;
end;
$$;

-- 4. RPC de lecture sécurisée par mot de passe commun
create or replace function public.pull_learner_progress(p_secret text, p_profile_id text)
returns table (state_json jsonb, updated_at timestamptz)
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public._verify_or_init_sync_secret(p_secret);

  if p_profile_id not in ('matthieu', 'agathe') then
    raise exception 'INVALID_PROFILE';
  end if;

  return query
  select lp.state_json, lp.updated_at
  from public.learner_progress lp
  where lp.profile_id = p_profile_id;
end;
$$;

-- 5. RPC d'écriture sécurisée par mot de passe commun
create or replace function public.push_learner_progress(p_secret text, p_profile_id text, p_state jsonb)
returns timestamptz
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_now timestamptz := now();
begin
  perform public._verify_or_init_sync_secret(p_secret);

  if p_profile_id not in ('matthieu', 'agathe') then
    raise exception 'INVALID_PROFILE';
  end if;

  insert into public.learner_progress (profile_id, state_json, updated_at)
  values (p_profile_id, coalesce(p_state, '{}'::jsonb), v_now)
  on conflict (profile_id)
  do update set state_json = excluded.state_json, updated_at = excluded.updated_at;

  return v_now;
end;
$$;

revoke all on function public._verify_or_init_sync_secret(text) from public;
grant execute on function public.pull_learner_progress(text, text) to anon, authenticated;
grant execute on function public.push_learner_progress(text, text, jsonb) to anon, authenticated;
