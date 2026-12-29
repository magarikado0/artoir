import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useResolvedSession } from '../lib/useResolvedSession'
import Header, { Icon } from '../components/Header'
import BottomNav from '../components/BottomNav'
import ArtworkMedia from '../components/ArtworkMedia'
import ArtworkViewer from '../components/ArtworkViewer'
import ImageUploader from '../components/ImageUploader'
import ArtworkCreateModal from '../components/ArtworkCreateModal'
import ArtworkEditModal from '../components/ArtworkEditModal'
import LoadingFrames from '../components/LoadingFrames'
import ExhibitionStatusBadge from '../components/ExhibitionStatusBadge'
import { ExhibitionCardMedia } from '../components/ExhibitionListCard'
import { useDelayedLoading } from '../lib/useDelayedLoading'
import { T, fmtDateRangeShort, pad2 } from '../lib/tokens'
import { useIsDesktop } from '../lib/useIsDesktop'
import { attachNormalizedCreators, normalizeProfile } from '../lib/profile'
import { getGalleryThumbnailUrl } from '../lib/imageUrl'
import { getArtworkUploadConfigError, isMissingImageDimensionColumnError, omitImageDimensionFields, uploadArtworkImage } from '../lib/artworkUpload'
import { isExtendedColumnError, omitExtendedArtworkFields } from '../lib/artworkMeta'
import { listUserCurations } from '../lib/curations'
import { getExhibitionThumbnailUrl, getExhibitionVisibilityLabel, isPublicExhibition, mapExhibitionListRow } from '../lib/exhibition'
import { deleteExhibition } from '../lib/deleteExhibition'
import { profilePath } from '../lib/profileRoutes'

function LoggedOut({ isDesktop }) {
  const navigate = useNavigate()
  const benefits = [
    ['01', 'プロフィールを設定する', '表示名とIDを決めて、artoirを始める。'],
    ['02', '団体を作成する', '部・サークル・研究室の展示活動をまとめる。'],
    ['03', '作品を管理する', '作品画像・作者プロフィール・説明文を整理する。'],
  ]

  const content = (
    <>
      <div className="ui-screen-title" style={{ marginTop: isDesktop ? 8 : 6 }}>アカウント</div>
      <div className="ui-screen-subtitle" style={{ fontFamily: isDesktop ? T.serifBody : undefined, marginBottom: isDesktop ? 22 : undefined }}>
        ログインすると、プロフィールと団体の展覧会を管理できます。
      </div>
      <button onClick={() => navigate('/login')} className="ui-btn ui-btn--primary ui-btn-block" style={{ marginTop: isDesktop ? 0 : 22, justifyContent: 'space-between' }}>
        <span>ログイン / 新規登録</span>
        <span aria-hidden="true">→</span>
      </button>
      <div className="ui-account-benefits" style={{ marginTop: isDesktop ? undefined : 32 }}>
        <div className="ui-section-label" style={{ margin: '0 0 8px', paddingBottom: 8, borderBottom: `1px solid ${T.lineSoft}` }}>ログインでできること</div>
        {benefits.map(([n, title, desc]) => (
          <div key={n} className="ui-account-row" style={{ display: 'grid', gridTemplateColumns: '32px 1fr', gap: 10 }}>
            <div style={{ fontSize: 12, color: isDesktop ? T.inkMuted : T.accent }}>{n}</div>
            <div>
              <div style={{ fontFamily: T.serif, fontSize: 15, color: T.ink }}>{title}</div>
              <div style={{ marginTop: 4, fontSize: 12, color: T.inkSoft, lineHeight: 1.7 }}>{desc}</div>
            </div>
          </div>
        ))}
      </div>
    </>
  )

  return <div className={`ui-account-surface ${isDesktop ? 'ui-account-surface-desktop' : ''}`}>{content}</div>
}

function ProfileSummary({ profile }) {
  return (
    <section className="ui-account-section">
      <div className="ui-account-section-head">
        <div className="ui-profile-summary-actions">
          <Link to="/account/setup" className="ui-inline-edit-action">
            <span>プロフィール編集</span>
          </Link>
        </div>
      </div>
      <div className="ui-screen-title" style={{ fontSize: 28 }}>{profile.display_name}</div>
      <div style={{ marginTop: 6, fontSize: 13, color: T.inkMuted }}>@{profile.slug}</div>
      {profile.bio && <p className="ui-screen-subtitle" style={{ marginTop: 10 }}>{profile.bio}</p>}
    </section>
  )
}

function AccountExhibitionCard({ exhibition, onOpen, onDelete }) {
  const thumbnailUrl = getExhibitionThumbnailUrl(exhibition)
  return (
    <div
      className="ui-list-card ui-exhibition-list-card"
      onClick={() => onOpen(exhibition)}
      style={{ cursor: 'pointer' }}
    >
      <div className="ui-exhibition-list-card-media">
        <ExhibitionCardMedia thumbnailUrl={thumbnailUrl} title={exhibition.title} />
      </div>
      <div className="ui-exhibition-list-card-body">
        {!isPublicExhibition(exhibition) && (
          <div className="ui-exhibition-list-card-meta">
            <span className="ui-visibility-badge">{getExhibitionVisibilityLabel(exhibition)}</span>
          </div>
        )}
        <div className="ui-exhibition-list-card-content">
          <div className="ui-exhibition-list-card-title">{exhibition.title}</div>
          {exhibition.location?.trim() && (
            <div className="ui-exhibition-list-card-location">{exhibition.location}</div>
          )}
        </div>
        <div className="ui-exhibition-list-card-footer">
          <span className="ui-exhibition-list-card-period">
            <ExhibitionStatusBadge exhibition={exhibition} />
            <span className="ui-exhibition-list-card-date">
              {fmtDateRangeShort(exhibition.start_date, exhibition.end_date)}
            </span>
          </span>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              onDelete(exhibition)
            }}
            className="ui-artwork-sort-card-delete"
          >
            削除
          </button>
        </div>
      </div>
    </div>
  )
}

function AccountArtworkCard({ artwork, onOpen, onEdit }) {
  const exhibition = artwork?.exhibitions
  const hasOwner = Boolean(exhibition?.organizations?.slug || exhibition?.profiles?.slug || artwork?.profiles?.slug)
  const isOwnProfileWork = Boolean(artwork?.profile_id || exhibition?.profile_id)
  const hasTitle = Boolean(artwork.title?.trim())
  if (!artwork?.image_url || !exhibition || !hasOwner) return null

  return (
    <div className="ui-list-card ui-profile-artwork-card">
      <div className="ui-account-artwork-media">
        <button type="button" onClick={() => onOpen(artwork)} className="ui-account-artwork-preview">
          <ArtworkMedia
            src={getGalleryThumbnailUrl(artwork.image_url)}
            alt=""
            decorative
            loading="lazy"
            aspectRatio="1 / 1"
            fit="contain"
            className="ui-profile-artwork-media"
            wrapperStyle={{ background: T.surfaceMuted }}
          />
        </button>
        {isOwnProfileWork && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onEdit(artwork) }}
            className="ui-account-artwork-edit"
            aria-label="作品を編集"
          >
            <Icon name="edit" size={15} />
          </button>
        )}
      </div>
      {hasTitle && (
        <div className="ui-profile-artwork-card-body">
          <div className="ui-profile-artwork-title">{artwork.title}</div>
        </div>
      )}
    </div>
  )
}

function OrganizationSelector({ orgs, onSelect, isDesktop }) {
  return (
    <section className="ui-account-section">
      <div className="ui-account-section-head">
        <div className="ui-kicker">団体</div>
        <Link to="/account/organizations/new" className="ui-btn ui-btn--accent">
          <Icon name="plus" size={15} />
          <span>団体を作成</span>
        </Link>
      </div>
      {orgs.length === 0 ? (
        <p className="ui-panel" style={{ color: T.inkMuted, fontSize: 13 }}>管理している団体はまだありません</p>
      ) : (
        <div className="ui-org-table ui-account-org-picker-table">
          <div className="ui-org-table-head" aria-hidden="true">
            <span>No.</span>
            <span>団体</span>
            <span className="ui-account-org-picker-head-go" />
          </div>
          <div className="ui-org-list">
            {orgs.map((org, i) => (
              <button key={org.id} type="button" onClick={() => onSelect(org)} className="ui-org-row ui-account-org-pick-btn">
                <div className="ui-org-index">{pad2(i + 1)}</div>
                <div style={{ minWidth: 0 }}>
                  <div className="ui-org-name-row">
                    <span className="ui-org-name">{org.name}</span>
                  </div>
                  {org.description && (
                    <div className="ui-org-description">
                      {org.description.slice(0, isDesktop ? 120 : 50)}
                      {org.description.length > (isDesktop ? 120 : 50) ? '…' : ''}
                    </div>
                  )}
                </div>
                <div className="ui-account-org-pick-go" aria-hidden="true">→</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

export default function AccountPage() {
  const { session, ready } = useResolvedSession()
  const isDesktop = useIsDesktop()
  const navigate = useNavigate()
  const [profile, setProfile] = useState(null)
  const [orgs, setOrgs] = useState([])
  const [exhibitions, setExhibitions] = useState([])
  const [artworks, setArtworks] = useState([])
  const [curations, setCurations] = useState([])
  const [selectedArtwork, setSelectedArtwork] = useState(null)
  const [createFile, setCreateFile] = useState(null)
  const [editTarget, setEditTarget] = useState(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editSaving, setEditSaving] = useState(false)
  const [editDeleting, setEditDeleting] = useState(false)
  const [editError, setEditError] = useState('')
  const [loading, setLoading] = useState(true)
  const [profileMissing, setProfileMissing] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [deleteExhibitionTarget, setDeleteExhibitionTarget] = useState(null)
  const [deletingExhibition, setDeletingExhibition] = useState(false)

  useEffect(() => {
    if (!ready) return undefined
    if (!supabase || !session) {
      setProfile(null)
      setOrgs([])
      setExhibitions([])
      setArtworks([])
      setSelectedArtwork(null)
      setProfileMissing(false)
      setLoadError('')
      setLoading(false)
      return undefined
    }

    let cancelled = false
    setLoading(true)
    async function load() {
      try {
        const [
          { data: profileData, error: profileError },
          { data: membershipRows, error: membershipError },
          { data: exhibitionRows, error: exhibitionsError },
        ] = await Promise.all([
          supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle(),
          supabase
            .from('organization_members')
            .select('role, organizations(*)')
            .eq('profile_id', session.user.id),
          supabase
            .from('exhibitions')
            .select('*, artworks!artworks_exhibition_id_fkey(image_url, order)')
            .eq('profile_id', session.user.id)
            .order('start_date', { ascending: false }),
        ])
        if (cancelled) return
        if (profileError) {
          setProfile(null)
          setProfileMissing(false)
          setLoadError(profileError.message || 'プロフィールの読み込みに失敗しました。')
          setOrgs([])
          setExhibitions([])
          setArtworks([])
          return
        }
        setProfile(normalizeProfile(profileData))
        setProfileMissing(!profileData)
        setLoadError(membershipError?.message || exhibitionsError?.message || '')
        setOrgs((membershipRows || []).map((row) => row.organizations).filter(Boolean))
        setExhibitions((exhibitionRows || []).map(mapExhibitionListRow))
        listUserCurations(session.user.id).then((list) => {
          if (!cancelled) setCurations(list)
        }).catch(() => {})
        if (profileData?.id) {
          const { data: artworkRows, error: artworkError } = await supabase
            .from('artworks')
            .select('*, artwork_creators(profile_id, display_order, profiles(id, slug, display_name))')
            .eq('profile_id', profileData.id)
            .order('order')
          if (cancelled) return
          if (artworkError) setLoadError(artworkError.message || '')
          setArtworks((artworkRows || []).map((artwork) => attachNormalizedCreators({
            ...artwork,
            profile_id: profileData.id,
            exhibitions: {
              id: null,
              title: '',
              slug: '',
              profile_id: profileData.id,
              organizations: null,
              profiles: profileData,
            },
          })).filter((artwork) => artwork?.image_url))
        } else {
          setArtworks([])
        }
      } catch {
        if (!cancelled) {
          setProfile(null)
          setOrgs([])
          setExhibitions([])
          setArtworks([])
          setProfileMissing(false)
          setLoadError('アカウント情報の読み込みに失敗しました。')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [session, ready])

  function handleSelectOrg(org) {
    navigate(`/${org.slug}/dashboard`)
  }

  function openExhibition(exhibition) {
    navigate(`${profilePath(profile.slug)}/dashboard/exhibitions/${exhibition.id}/artworks`, {
      state: { showExhibitionPageLoading: true },
    })
  }

  async function handleDeleteExhibition() {
    if (!deleteExhibitionTarget || !supabase) return
    setDeletingExhibition(true)
    try {
      const { error } = await deleteExhibition(supabase, deleteExhibitionTarget.id)
      if (error) {
        setLoadError(error.message || '個人展覧会の削除に失敗しました。')
        return
      }
      setExhibitions((prev) => prev.filter((exhibition) => exhibition.id !== deleteExhibitionTarget.id))
      setDeleteExhibitionTarget(null)
    } catch (error) {
      setLoadError(error?.message || '個人展覧会の削除に失敗しました。')
    } finally {
      setDeletingExhibition(false)
    }
  }

  async function handleSignOut() {
    if (!supabase) return
    await supabase.auth.signOut()
    navigate('/exhibitions')
  }

  async function handleAddWork(file) {
    if (!profile?.id) {
      setLoadError('プロフィールを読み込めていません。')
      return false
    }
    if (file instanceof File) setCreateFile(file)
    return true
  }

  function openEditArtwork(artwork) {
    setEditTarget(artwork)
    setEditTitle(artwork.title || '')
    setEditDescription(artwork.description || '')
    setEditError('')
  }

  async function handleEditSave(imageBlob, metaUpdates = {}) {
    if (!editTarget || !supabase) return
    setEditSaving(true)
    setEditError('')
    try {
      let imageUpdates = {}
      if (imageBlob) {
        const configError = getArtworkUploadConfigError()
        if (configError) throw new Error(configError)
        const baseName = editTarget.file_name?.replace(/\.[^.]+$/, '') || `artwork-${editTarget.id}`
        const uploadName = `${baseName}-edit.${imageBlob.type === 'image/png' ? 'png' : 'jpg'}`
        const uploaded = await uploadArtworkImage(imageBlob, uploadName)
        imageUpdates = { image_url: uploaded.url, file_size: imageBlob.size, image_width: uploaded.width, image_height: uploaded.height }
      }

      const updates = { title: editTitle.trim(), description: editDescription.trim() || null, ...metaUpdates, ...imageUpdates }
      let { error } = await supabase.from('artworks').update(updates).eq('id', editTarget.id)
      if (error && (isMissingImageDimensionColumnError(error) || isExtendedColumnError(error))) {
        const fallbackUpdates = omitExtendedArtworkFields(omitImageDimensionFields(updates))
        ;({ error } = await supabase.from('artworks').update(fallbackUpdates).eq('id', editTarget.id))
      }
      if (error) throw error

      const updated = { ...editTarget, ...updates }
      setArtworks((prev) => prev.map((artwork) => artwork.id === editTarget.id ? updated : artwork))
      setSelectedArtwork((prev) => prev?.id === editTarget.id ? updated : prev)
      setEditTarget(null)
    } catch (error) {
      setEditError(error.message || '保存に失敗しました。')
    } finally {
      setEditSaving(false)
    }
  }

  async function handleEditDelete() {
    if (!editTarget || !supabase) return
    const ok = window.confirm(editTarget.title?.trim() ? `「${editTarget.title}」を削除しますか？` : 'この作品を削除しますか？')
    if (!ok) return
    setEditDeleting(true)
    setEditError('')
    const { error } = await supabase.from('artworks').delete().eq('id', editTarget.id)
    setEditDeleting(false)
    if (error) {
      setEditError(error.message || '削除に失敗しました。')
      return
    }
    setArtworks((prev) => prev.filter((artwork) => artwork.id !== editTarget.id))
    setSelectedArtwork((prev) => prev?.id === editTarget.id ? null : prev)
    setEditTarget(null)
  }

  const showSessionLoading = useDelayedLoading(!ready)
  if (!showSessionLoading && !loading && session && profileMissing) return <Navigate to="/account/setup" replace />

  function renderContent() {
    if (showSessionLoading) {
      return (
        <div style={{ minHeight: 240, display: 'grid', placeItems: 'center' }}>
          <LoadingFrames />
        </div>
      )
    }

    if (!session) return <LoggedOut isDesktop={isDesktop} />

    if (loading) {
      return (
        <div style={{ minHeight: 240 }} />
      )
    }

    if (!profile) {
      return (
        <div className="ui-account-surface">
          <div className="ui-kicker">プロフィール</div>
          <div style={{ marginTop: 8, fontFamily: T.serif, fontSize: 22, color: T.ink }}>プロフィールを読み込めませんでした</div>
          <div style={{ marginTop: 8, fontSize: 12, color: T.accent, lineHeight: 1.7 }}>{loadError || '時間をおいて再度お試しください。'}</div>
          <button type="button" onClick={handleSignOut} className="ui-btn ui-btn--ghost" style={{ marginTop: 18 }}>
            ログアウト
          </button>
        </div>
      )
    }

    return (
      <>
        <ProfileSummary profile={profile} />
        {loadError && (
          <div className="ui-alert ui-alert--error" style={{ marginBottom: 16 }}>{loadError}</div>
        )}

        <OrganizationSelector orgs={orgs} onSelect={handleSelectOrg} isDesktop={isDesktop} />

        <section className="ui-account-section">
          <div className="ui-account-section-head">
            <div className="ui-kicker">作品</div>
            <ImageUploader
              variant="button"
              buttonClassName="ui-pill-action--accent"
              buttonLabel="作品を追加"
              onFileSelected={handleAddWork}
            >
              <Icon name="plus" size={15} />
              <span>作品を追加</span>
            </ImageUploader>
          </div>
          {artworks.length > 0 ? (
            <div className="ui-profile-artwork-grid ui-account-artwork-grid">
              {artworks.map((artwork) => (
                <AccountArtworkCard key={artwork.id} artwork={artwork} onOpen={setSelectedArtwork} onEdit={openEditArtwork} />
              ))}
            </div>
          ) : (
            <p className="ui-panel" style={{ color: T.inkMuted, fontSize: 13 }}>作品がまだありません</p>
          )}
        </section>

        <section className="ui-account-section">
          <div className="ui-account-section-head">
            <div className="ui-kicker">個人展覧会</div>
            <button
              type="button"
              onClick={() => navigate(`${profilePath(profile.slug)}/dashboard/exhibitions/new`)}
              className="ui-btn ui-btn--accent"
            >
              <Icon name="plus" size={15} />
              <span>個人展覧会を作成</span>
            </button>
          </div>

          {deleteExhibitionTarget && (
            <div className="ui-confirm" style={{ marginBottom: 16 }}>
              <div className="ui-kicker">削除の確認</div>
              <div className="ui-confirm-msg">
                {deleteExhibitionTarget.title?.trim()
                  ? `「${deleteExhibitionTarget.title}」と登録済みの作品をすべて削除します。`
                  : 'この個人展覧会と登録済みの作品をすべて削除します。'}
              </div>
              <div className="ui-btn-row" style={{ marginTop: 16 }}>
                <button
                  type="button"
                  onClick={() => setDeleteExhibitionTarget(null)}
                  disabled={deletingExhibition}
                  className="ui-btn ui-btn--ghost"
                >
                  キャンセル
                </button>
                <button
                  type="button"
                  onClick={handleDeleteExhibition}
                  disabled={deletingExhibition}
                  className="ui-btn ui-btn--danger"
                >
                  {deletingExhibition ? '削除中…' : '削除する'}
                </button>
              </div>
            </div>
          )}

          {exhibitions.length > 0 ? (
            <div className="ui-exhibition-list-grid">
              {exhibitions.map((exhibition) => (
                <AccountExhibitionCard
                  key={exhibition.id}
                  exhibition={exhibition}
                  onOpen={openExhibition}
                  onDelete={setDeleteExhibitionTarget}
                />
              ))}
            </div>
          ) : (
            <p className="ui-panel" style={{ color: T.inkMuted, fontSize: 13 }}>個人展覧会がまだありません</p>
          )}
        </section>

        <section className="ui-account-section">
          <div className="ui-account-section-head">
            <div className="ui-kicker">私設展（キュレーション）</div>
            <Link to="/collections" className="ui-btn ui-btn--secondary" style={{ minHeight: 34, fontSize: 12 }}>
              一覧を見る
            </Link>
          </div>
          {curations.length > 0 ? (
            <div className="artoir-studio-curation-list">
              {curations.map((c) => (
                <div key={c.id} className="artoir-studio-curation-row">
                  <div>
                    <div className="artoir-studio-curation-title">{c.title}</div>
                    <div className="artoir-studio-curation-meta">
                      {c.items.length} works · {c.isPublic ? '公開' : '非公開'}
                    </div>
                  </div>
                  <div className="artoir-studio-curation-actions">
                    <Link to={`/collections/${c.id}/3d`} className="ui-btn ui-btn--ghost" style={{ minHeight: 34, fontSize: 12 }}>
                      3D空間
                    </Link>
                    <Link to={`/studio/collections/${c.id}`} className="ui-btn ui-btn--secondary" style={{ minHeight: 34, fontSize: 12 }}>
                      編集
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="ui-panel" style={{ color: T.inkMuted, fontSize: 13 }}>
              私設展はまだありません。作品詳細ビューアの「私設展に追加」から作成できます。
            </p>
          )}
        </section>

        <button type="button" onClick={handleSignOut} className="ui-btn ui-btn--ghost" style={{ marginTop: 20 }}>
          ログアウト
        </button>
      </>
    )
  }

  if (isDesktop) return (
    <div className="ui-page-shell">
      <Header activeTab="account" />
      <main className="ui-app-main ui-account-main">{renderContent()}</main>
      {selectedArtwork && (
        <ArtworkViewer
          artworks={[selectedArtwork]}
          initialArtwork={selectedArtwork}
          onClose={() => setSelectedArtwork(null)}
        />
      )}
      <ArtworkCreateModal
        open={Boolean(createFile)}
        file={createFile}
        profileId={profile?.id}
        nextOrder={artworks.length > 0 ? Math.max(...artworks.map((artwork) => artwork.order ?? 0)) + 1 : 1}
        creatorOptions={profile ? [profile] : []}
        defaultCreatorIds={profile ? [profile.id] : []}
        showCreatorPicker={false}
        onClose={() => setCreateFile(null)}
        onCreated={(newWork) => {
          if (!newWork) return
          setArtworks((prev) => [...prev, {
            ...newWork,
            exhibitions: { id: null, title: '', slug: '', profile_id: profile.id, profiles: { id: profile.id, slug: profile.slug, display_name: profile.display_name } },
          }])
          setCreateFile(null)
        }}
      />
      {editTarget && (
        <ArtworkEditModal
          artwork={editTarget}
          title={editTitle}
          description={editDescription}
          saving={editSaving}
          deleting={editDeleting}
          error={editError}
          onTitleChange={setEditTitle}
          onDescriptionChange={setEditDescription}
          onSave={handleEditSave}
          onDelete={handleEditDelete}
          onClose={() => setEditTarget(null)}
        />
      )}
    </div>
  )

  return (
    <div className="ui-page-shell">
      <Header activeTab="account" />
      <main className="ui-app-main ui-account-main">{renderContent()}</main>
      {selectedArtwork && (
        <ArtworkViewer
          artworks={[selectedArtwork]}
          initialArtwork={selectedArtwork}
          onClose={() => setSelectedArtwork(null)}
        />
      )}
      <ArtworkCreateModal
        open={Boolean(createFile)}
        file={createFile}
        profileId={profile?.id}
        nextOrder={artworks.length > 0 ? Math.max(...artworks.map((artwork) => artwork.order ?? 0)) + 1 : 1}
        creatorOptions={profile ? [profile] : []}
        defaultCreatorIds={profile ? [profile.id] : []}
        showCreatorPicker={false}
        onClose={() => setCreateFile(null)}
        onCreated={(newWork) => {
          if (!newWork) return
          setArtworks((prev) => [...prev, {
            ...newWork,
            exhibitions: { id: null, title: '', slug: '', profile_id: profile.id, profiles: { id: profile.id, slug: profile.slug, display_name: profile.display_name } },
          }])
          setCreateFile(null)
        }}
      />
      {editTarget && (
        <ArtworkEditModal
          artwork={editTarget}
          title={editTitle}
          description={editDescription}
          saving={editSaving}
          deleting={editDeleting}
          error={editError}
          onTitleChange={setEditTitle}
          onDescriptionChange={setEditDescription}
          onSave={handleEditSave}
          onDelete={handleEditDelete}
          onClose={() => setEditTarget(null)}
        />
      )}
      <BottomNav active="account" />
    </div>
  )
}
