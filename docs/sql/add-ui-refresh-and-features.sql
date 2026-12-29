-- Artoir UI Refresh & Differentiating Features Schema Migration
-- 適用: Supabase SQL Editor で実行（冪等）
-- 対象:
--   1. artworks: 実寸cm・制作年・技法・釈文・背景壁色・制作過程レイヤー・私設展引用許可・視線ヒートマップ公開
--   2. exhibitions: 3D空間テーマ・壁面定義・作品配置座標
--   3. curated_collections / curated_collection_items: 私設キュレーション（リミックス展）
--   4. artwork_attention_grids + record_artwork_attention RPC: 視線の余韻（匿名・軽量集計）

-- 1. artworks 拡張カラム
alter table public.artworks add column if not exists width_cm numeric;
alter table public.artworks add column if not exists height_cm numeric;
alter table public.artworks add column if not exists depth_cm numeric;
alter table public.artworks add column if not exists year text;
alter table public.artworks add column if not exists medium text;
alter table public.artworks add column if not exists transcription text;
alter table public.artworks add column if not exists default_backdrop text not null default 'washi';
alter table public.artworks add column if not exists process_layers jsonb not null default '[]'::jsonb;
alter table public.artworks add column if not exists allow_curation boolean not null default true;
alter table public.artworks add column if not exists show_public_attention boolean not null default false;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'artworks_default_backdrop_check'
      and conrelid = 'public.artworks'::regclass
  ) then
    alter table public.artworks
      add constraint artworks_default_backdrop_check
      check (default_backdrop in ('washi', 'white', 'dark'));
  end if;
end $$;

-- 2. exhibitions 拡張カラム
alter table public.exhibitions add column if not exists space_theme text not null default 'washi';
alter table public.exhibitions add column if not exists gallery_walls jsonb not null default '[]'::jsonb;
alter table public.exhibitions add column if not exists artwork_placements jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'exhibitions_space_theme_check'
      and conrelid = 'public.exhibitions'::regclass
  ) then
    alter table public.exhibitions
      add constraint exhibitions_space_theme_check
      check (space_theme in ('washi', 'white_cube', 'dark_gallery'));
  end if;
end $$;

-- 3. 私設キュレーション（curated_collections & curated_collection_items）
create table if not exists public.curated_collections (
  id uuid primary key default gen_random_uuid(),
  curator_user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text,
  space_theme text not null default 'washi' check (space_theme in ('washi', 'white_cube', 'dark_gallery')),
  is_public boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists curated_collections_curator_idx
  on public.curated_collections (curator_user_id);

create index if not exists curated_collections_public_idx
  on public.curated_collections (is_public, created_at desc);

create table if not exists public.curated_collection_items (
  id uuid primary key default gen_random_uuid(),
  collection_id uuid not null references public.curated_collections(id) on delete cascade,
  artwork_id uuid not null references public.artworks(id) on delete cascade,
  "order" integer not null default 0,
  curator_note text,
  created_at timestamptz not null default now(),
  unique (collection_id, artwork_id)
);

create index if not exists curated_collection_items_collection_idx
  on public.curated_collection_items (collection_id, "order");

alter table public.curated_collections enable row level security;
alter table public.curated_collection_items enable row level security;

drop policy if exists "Public can read public curated collections" on public.curated_collections;
create policy "Public can read public curated collections"
  on public.curated_collections
  for select
  using (is_public = true or auth.uid() = curator_user_id);

drop policy if exists "Curator can manage own curated collections" on public.curated_collections;
create policy "Curator can manage own curated collections"
  on public.curated_collections
  for all
  to authenticated
  using (auth.uid() = curator_user_id)
  with check (auth.uid() = curator_user_id);

drop policy if exists "Public can read items of readable curated collections" on public.curated_collection_items;
create policy "Public can read items of readable curated collections"
  on public.curated_collection_items
  for select
  using (
    exists (
      select 1 from public.curated_collections c
      where c.id = collection_id
        and (c.is_public = true or c.curator_user_id = auth.uid())
    )
  );

drop policy if exists "Curator can manage own curated collection items" on public.curated_collection_items;
create policy "Curator can manage own curated collection items"
  on public.curated_collection_items
  for all
  to authenticated
  using (
    exists (
      select 1 from public.curated_collections c
      where c.id = collection_id and c.curator_user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.curated_collections c
      where c.id = collection_id and c.curator_user_id = auth.uid()
    )
  );

-- 4. 視線の余韻（artwork_attention_grids — 個人識別子なし・軽量集計）
create table if not exists public.artwork_attention_grids (
  artwork_id uuid primary key references public.artworks(id) on delete cascade,
  grid_width integer not null default 32,
  grid_height integer not null default 32,
  cells jsonb not null default '[]'::jsonb,
  total_sessions integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.artwork_attention_grids enable row level security;

drop policy if exists "Anyone can read attention grids" on public.artwork_attention_grids;
create policy "Anyone can read attention grids"
  on public.artwork_attention_grids
  for select
  using (true);

create or replace function public.record_artwork_attention(
  p_artwork_id uuid,
  p_points jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_w integer := 32;
  v_h integer := 32;
  v_len integer := 1024;
  v_cells numeric[];
  v_existing jsonb;
  v_point jsonb;
  v_nx numeric;
  v_ny numeric;
  v_weight numeric;
  v_gx integer;
  v_gy integer;
  v_idx integer;
  v_i integer;
begin
  if p_artwork_id is null or p_points is null or jsonb_typeof(p_points) <> 'array' then
    return;
  end if;

  if jsonb_array_length(p_points) = 0 or jsonb_array_length(p_points) > 64 then
    return;
  end if;

  select cells into v_existing
  from public.artwork_attention_grids
  where artwork_id = p_artwork_id
  for update;

  v_cells := array_fill(0::numeric, array[v_len]);

  if v_existing is not null and jsonb_typeof(v_existing) = 'array' and jsonb_array_length(v_existing) = v_len then
    for v_i in 0..(v_len - 1) loop
      v_cells[v_i + 1] := coalesce((v_existing ->> v_i)::numeric, 0);
    end loop;
  end if;

  for v_point in select value from jsonb_array_elements(p_points) loop
    v_nx := greatest(0, least(0.9999, coalesce((v_point ->> 'nx')::numeric, 0.5)));
    v_ny := greatest(0, least(0.9999, coalesce((v_point ->> 'ny')::numeric, 0.5)));
    v_weight := greatest(0.1, least(5.0, coalesce((v_point ->> 'weight')::numeric, 1.0)));
    v_gx := floor(v_nx * v_w)::integer;
    v_gy := floor(v_ny * v_h)::integer;
    v_idx := v_gy * v_w + v_gx + 1;
    if v_idx >= 1 and v_idx <= v_len then
      v_cells[v_idx] := v_cells[v_idx] + v_weight;
    end if;
  end loop;

  insert into public.artwork_attention_grids (artwork_id, grid_width, grid_height, cells, total_sessions, updated_at)
  values (p_artwork_id, v_w, v_h, to_jsonb(v_cells), 1, now())
  on conflict (artwork_id) do update
    set cells = excluded.cells,
        total_sessions = public.artwork_attention_grids.total_sessions + 1,
        updated_at = now();
end;
$$;

grant execute on function public.record_artwork_attention(uuid, jsonb) to anon, authenticated;
