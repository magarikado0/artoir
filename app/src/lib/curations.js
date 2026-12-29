import { supabase } from './supabase'
import { attachNormalizedCreators } from './profile'
import { normalizeSpaceTheme } from './artworkMeta'

const LOCAL_KEY = 'artoir:curatedCollections:v1'

function isMissingTableError(error) {
  if (!error) return false
  const code = String(error.code || '')
  const msg = String(error.message || '')
  return code === '42P01'
    || code === 'PGRST205'
    || /curated_collections/.test(msg)
}

function readLocalStore() {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeLocalStore(collections) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(collections))
  } catch {
    /* ignore */
  }
}

function makeLocalId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

const ARTWORK_SELECT = [
  'id, title, description, image_url, image_width, image_height, exhibition_id, profile_id',
  'exhibitions(id, title, slug, start_date, end_date, location, organizations(id, name, slug), profiles!exhibitions_profile_id_fkey(id, display_name, slug))',
  'owner_profile:profiles!artworks_profile_id_fkey(id, slug, display_name)',
  'artwork_creators(profile_id, display_order, profiles(id, slug, display_name))',
].join(', ')

const ARTWORK_SELECT_EXTENDED = [
  'id, title, description, image_url, image_width, image_height, width_cm, height_cm, depth_cm, year, medium, transcription, default_backdrop, process_layers, allow_curation, show_public_attention, exhibition_id, profile_id',
  'exhibitions(id, title, slug, start_date, end_date, location, organizations(id, name, slug), profiles!exhibitions_profile_id_fkey(id, display_name, slug))',
  'owner_profile:profiles!artworks_profile_id_fkey(id, slug, display_name)',
  'artwork_creators(profile_id, display_order, profiles(id, slug, display_name))',
].join(', ')

async function hydrateArtworksByIds(artworkIds) {
  const uniqueIds = [...new Set(artworkIds.filter(Boolean))]
  if (!uniqueIds.length || !supabase) return new Map()
  let { data, error } = await supabase
    .from('artworks')
    .select(ARTWORK_SELECT_EXTENDED)
    .in('id', uniqueIds)
  if (error) {
    ;({ data } = await supabase
      .from('artworks')
      .select(ARTWORK_SELECT)
      .in('id', uniqueIds))
  }
  const map = new Map()
  for (const row of data || []) {
    map.set(String(row.id), attachNormalizedCreators(row))
  }
  return map
}

async function hydrateCurators(userIds) {
  const uniqueIds = [...new Set(userIds.filter(Boolean))]
  if (!uniqueIds.length || !supabase) return new Map()
  const { data } = await supabase
    .from('profiles')
    .select('id, slug, display_name')
    .in('id', uniqueIds)
  const map = new Map()
  for (const row of data || []) map.set(String(row.id), row)
  return map
}

async function hydrateCollections(rawCollections) {
  const allArtworkIds = []
  const allCuratorIds = []
  for (const c of rawCollections) {
    allCuratorIds.push(c.curator_user_id)
    for (const item of c.items || []) allArtworkIds.push(item.artwork_id || item.artworkId)
  }
  const [artworkMap, curatorMap] = await Promise.all([
    hydrateArtworksByIds(allArtworkIds),
    hydrateCurators(allCuratorIds),
  ])

  return rawCollections.map((c) => {
    const items = (c.items || [])
      .slice()
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map((item) => {
        const artworkId = item.artwork_id || item.artworkId
        const artwork = artworkMap.get(String(artworkId)) || item.artworkSnapshot || null
        return {
          id: item.id || `${c.id}:${artworkId}`,
          artworkId,
          order: item.order ?? 0,
          curatorNote: item.curator_note ?? item.curatorNote ?? '',
          artwork,
        }
      })
      .filter((item) => item.artwork?.image_url)

    return {
      id: c.id,
      curatorUserId: c.curator_user_id || c.curatorUserId,
      curator: curatorMap.get(String(c.curator_user_id || c.curatorUserId)) || c.curator || null,
      title: c.title,
      description: c.description || '',
      spaceTheme: normalizeSpaceTheme(c.space_theme || c.spaceTheme),
      isPublic: c.is_public ?? c.isPublic ?? true,
      createdAt: c.created_at || c.createdAt || new Date().toISOString(),
      items,
    }
  })
}

export async function listPublicCurations() {
  if (supabase) {
    const { data, error } = await supabase
      .from('curated_collections')
      .select('*, curated_collection_items(id, artwork_id, order, curator_note)')
      .eq('is_public', true)
      .order('created_at', { ascending: false })

    if (!error && data) {
      const normalized = data.map((row) => ({
        ...row,
        items: row.curated_collection_items || [],
      }))
      return hydrateCollections(normalized)
    }
    if (error && !isMissingTableError(error)) {
      console.warn('[curations] listPublicCurations failed:', error.message)
    }
  }

  const local = readLocalStore().filter((c) => c.isPublic !== false)
  return hydrateCollections(local)
}

export async function listUserCurations(userId) {
  if (!userId) return []
  if (supabase) {
    const { data, error } = await supabase
      .from('curated_collections')
      .select('*, curated_collection_items(id, artwork_id, order, curator_note)')
      .eq('curator_user_id', userId)
      .order('created_at', { ascending: false })

    if (!error && data) {
      const normalized = data.map((row) => ({
        ...row,
        items: row.curated_collection_items || [],
      }))
      return hydrateCollections(normalized)
    }
    if (error && !isMissingTableError(error)) {
      console.warn('[curations] listUserCurations failed:', error.message)
    }
  }

  const local = readLocalStore().filter((c) => String(c.curatorUserId || c.curator_user_id) === String(userId))
  return hydrateCollections(local)
}

export async function getCurationById(collectionId) {
  if (!collectionId) return null
  if (supabase) {
    const { data, error } = await supabase
      .from('curated_collections')
      .select('*, curated_collection_items(id, artwork_id, order, curator_note)')
      .eq('id', collectionId)
      .maybeSingle()

    if (!error && data) {
      const [hydrated] = await hydrateCollections([{ ...data, items: data.curated_collection_items || [] }])
      return hydrated || null
    }
    if (error && !isMissingTableError(error)) {
      console.warn('[curations] getCurationById failed:', error.message)
    }
  }

  const local = readLocalStore().find((c) => String(c.id) === String(collectionId))
  if (!local) return null
  const [hydrated] = await hydrateCollections([local])
  return hydrated || null
}

export async function createCuration({ curatorUserId, title, description = '', spaceTheme = 'washi', isPublic = true, initialArtwork = null, curatorNote = '' }) {
  const cleanTitle = String(title || '').trim()
  if (!cleanTitle) throw new Error('タイトルを入力してください')
  const theme = normalizeSpaceTheme(spaceTheme)

  if (supabase && curatorUserId) {
    const { data, error } = await supabase
      .from('curated_collections')
      .insert({
        curator_user_id: curatorUserId,
        title: cleanTitle,
        description: description.trim() || null,
        space_theme: theme,
        is_public: Boolean(isPublic),
      })
      .select()
      .single()

    if (!error && data) {
      if (initialArtwork?.id) {
        await supabase.from('curated_collection_items').insert({
          collection_id: data.id,
          artwork_id: initialArtwork.id,
          order: 0,
          curator_note: curatorNote.trim() || null,
        })
      }
      return getCurationById(data.id)
    }
    if (error && !isMissingTableError(error)) throw error
  }

  const store = readLocalStore()
  const newCol = {
    id: makeLocalId(),
    curatorUserId,
    title: cleanTitle,
    description: description.trim(),
    spaceTheme: theme,
    isPublic: Boolean(isPublic),
    createdAt: new Date().toISOString(),
    items: initialArtwork?.id ? [{
      id: makeLocalId(),
      artworkId: initialArtwork.id,
      order: 0,
      curatorNote: curatorNote.trim(),
      artworkSnapshot: initialArtwork,
    }] : [],
  }
  writeLocalStore([newCol, ...store])
  const [hydrated] = await hydrateCollections([newCol])
  return hydrated
}

export async function addArtworkToCuration({ collectionId, artwork, curatorNote = '' }) {
  if (!collectionId || !artwork?.id) throw new Error('作品または私設展が選択されていません')

  if (supabase) {
    const { data: existing, error: fetchErr } = await supabase
      .from('curated_collection_items')
      .select('id, order')
      .eq('collection_id', collectionId)
      .order('order', { ascending: false })

    if (!fetchErr) {
      const nextOrder = existing?.length ? (existing[0].order ?? 0) + 1 : 0
      const { error: upsertErr } = await supabase
        .from('curated_collection_items')
        .upsert({
          collection_id: collectionId,
          artwork_id: artwork.id,
          order: nextOrder,
          curator_note: curatorNote.trim() || null,
        }, { onConflict: 'collection_id,artwork_id' })
      if (!upsertErr) return { persisted: 'supabase' }
      if (!isMissingTableError(upsertErr)) throw upsertErr
    } else if (!isMissingTableError(fetchErr)) {
      throw fetchErr
    }
  }

  const store = readLocalStore()
  const next = store.map((c) => {
    if (String(c.id) !== String(collectionId)) return c
    const items = Array.isArray(c.items) ? c.items.slice() : []
    const idx = items.findIndex((it) => String(it.artworkId || it.artwork_id) === String(artwork.id))
    if (idx >= 0) {
      items[idx] = { ...items[idx], curatorNote: curatorNote.trim() || items[idx].curatorNote, artworkSnapshot: artwork }
    } else {
      items.push({
        id: makeLocalId(),
        artworkId: artwork.id,
        order: items.length,
        curatorNote: curatorNote.trim(),
        artworkSnapshot: artwork,
      })
    }
    return { ...c, items }
  })
  writeLocalStore(next)
  return { persisted: 'local' }
}

export async function updateCuration(collectionId, { title, description, spaceTheme, isPublic, items }) {
  const cleanTitle = String(title || '').trim()
  if (!cleanTitle) throw new Error('タイトルを入力してください')
  const theme = normalizeSpaceTheme(spaceTheme)

  if (supabase) {
    const { error } = await supabase
      .from('curated_collections')
      .update({
        title: cleanTitle,
        description: description?.trim() || null,
        space_theme: theme,
        is_public: Boolean(isPublic),
        updated_at: new Date().toISOString(),
      })
      .eq('id', collectionId)

    if (!error) {
      if (Array.isArray(items)) {
        const { error: delErr } = await supabase
          .from('curated_collection_items')
          .delete()
          .eq('collection_id', collectionId)
        if (delErr) throw delErr
        if (items.length > 0) {
          const rows = items.map((it, idx) => ({
            collection_id: collectionId,
            artwork_id: it.artworkId,
            order: idx,
            curator_note: it.curatorNote?.trim() || null,
          }))
          const { error: insErr } = await supabase.from('curated_collection_items').insert(rows)
          if (insErr) throw insErr
        }
      }
      return getCurationById(collectionId)
    }
    if (!isMissingTableError(error)) throw error
  }

  const store = readLocalStore()
  const updated = store.map((c) => {
    if (String(c.id) !== String(collectionId)) return c
    return {
      ...c,
      title: cleanTitle,
      description: description?.trim() || '',
      spaceTheme: theme,
      isPublic: Boolean(isPublic),
      items: Array.isArray(items)
        ? items.map((it, idx) => ({
          id: it.id || makeLocalId(),
          artworkId: it.artworkId,
          order: idx,
          curatorNote: it.curatorNote?.trim() || '',
          artworkSnapshot: it.artwork || it.artworkSnapshot,
        }))
        : c.items,
    }
  })
  writeLocalStore(updated)
  return getCurationById(collectionId)
}

export async function deleteCuration(collectionId) {
  if (supabase) {
    const { error } = await supabase
      .from('curated_collections')
      .delete()
      .eq('id', collectionId)
    if (!error) return true
    if (!isMissingTableError(error)) throw error
  }

  const store = readLocalStore().filter((c) => String(c.id) !== String(collectionId))
  writeLocalStore(store)
  return true
}
