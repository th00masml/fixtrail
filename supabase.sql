-- Knowledge map: the table for your own Supabase project.
-- Paste all of it into the SQL Editor and press Run. Running it again does no harm.

create table if not exists public.knowledge_maps (
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  changed bigint not null,
  gone boolean not null default false,
  data jsonb,
  primary key (owner, id)
);

-- Each signed-in person reaches only their own rows. Without signing in nothing can be read.
alter table public.knowledge_maps enable row level security;
revoke all on table public.knowledge_maps from anon;
grant select, insert, update, delete on table public.knowledge_maps to authenticated;
drop policy if exists "Own maps only" on public.knowledge_maps;
create policy "Own maps only" on public.knowledge_maps for all to authenticated
  using ((select auth.uid()) = owner) with check ((select auth.uid()) = owner);

-- An older change that arrives late does not replace a newer one.
create or replace function public.knowledge_maps_keep_newest() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.changed < old.changed then return null; end if;
  return new;
end $$;
drop trigger if exists keep_newest on public.knowledge_maps;
create trigger keep_newest before update on public.knowledge_maps for each row execute function public.knowledge_maps_keep_newest();
