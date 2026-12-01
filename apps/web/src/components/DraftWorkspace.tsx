import React, { useEffect, useState } from 'react';
import {
  ALL_AESTHETICS,
  EDITING_PRESETS,
  type AestheticType,
  type CarouselDraft,
  type DraftPhoto,
  type EditingParameters,
  type EditingPresetId,
  type ExportRecord,
  type FeedbackEvent,
  type PhotoAnalysisResult,
  type PhotoAssetReference,
  type PublishingLifecycleState,
} from '@instacurate/shared-schemas';
import { AESTHETIC_METADATA } from '@instacurate/design-tokens';
import { renderEditedBlob } from '../lib/photoEditor.js';
import {
  buildExportRecord,
  downloadOrderedZip,
  prepareOrderedExportFiles,
  shareCarouselNatively,
  triggerBrowserDownload,
  type RenderedCarouselSlide,
} from '../lib/exporter.js';

interface DraftWorkspaceProps {
  drafts: CarouselDraft[];
  selectedDraftId: string;
  onSelectDraft: (draftId: string) => void;
  onUpdateDraft: (draft: CarouselDraft) => void;
  onRegenerateDrafts: () => void;
  onRecordFeedback: (event: Omit<FeedbackEvent, 'feedbackId' | 'schemaVersion' | 'timestamp'>) => void;
  getThumbUrl: (assetId: string) => string | undefined;
  getSourceBlob: (assetId: string) => Promise<Blob | undefined>;
  assets: PhotoAssetReference[];
  analyses: Map<string, PhotoAnalysisResult>;
  onExportCompleted: (record: ExportRecord, state: PublishingLifecycleState) => void;
  limitationNote?: string;
}

export const DraftWorkspace: React.FC<DraftWorkspaceProps> = ({
  drafts,
  selectedDraftId,
  onSelectDraft,
  onUpdateDraft,
  onRegenerateDrafts,
  onRecordFeedback,
  getThumbUrl,
  getSourceBlob,
  assets,
  analyses,
  onExportCompleted,
  limitationNote,
}) => {
  const activeDraft = drafts.find((d) => d.draftId === selectedDraftId) ?? drafts[0];
  const [subView, setSubView] = useState<'compare' | 'edit_carousel' | 'edit_photo' | 'captions' | 'export'>('compare');
  const [editingSlideIdx, setEditingSlideIdx] = useState<number>(0);
  const [previewBefore, setPreviewBefore] = useState(false);
  const [editedPreviewUrl, setEditedPreviewUrl] = useState<string | null>(null);
  const [stripExif, setStripExif] = useState(true);
  const [exportStatusMsg, setExportStatusMsg] = useState<string | null>(null);
  const [renderedSlides, setRenderedSlides] = useState<RenderedCarouselSlide[] | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [showAddPicker, setShowAddPicker] = useState(false);

  const activeSlide: DraftPhoto | undefined = activeDraft?.photos[editingSlideIdx] ?? activeDraft?.photos[0];

  useEffect(() => {
    let revokedUrl: string | null = null;
    let cancelled = false;
    async function renderPreview() {
      if (subView !== 'edit_photo' || !activeSlide || previewBefore) {
        setEditedPreviewUrl(null);
        return;
      }
      const blob = await getSourceBlob(activeSlide.assetId);
      if (!blob || cancelled) return;
      try {
        const edited = await renderEditedBlob(blob, activeSlide.edits, 640, 0.85);
        if (cancelled) return;
        revokedUrl = URL.createObjectURL(edited);
        setEditedPreviewUrl(revokedUrl);
      } catch {
        setEditedPreviewUrl(null);
      }
    }
    renderPreview();
    return () => {
      cancelled = true;
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [subView, activeSlide, previewBefore, getSourceBlob]);

  if (!activeDraft) {
    return (
      <div className="card">
        <h3>No Drafts Generated Yet</h3>
        <p className="muted">
          Select photos on the Home tab or load the Demo Sample Pack to generate three distinct Instagram drafts.
        </p>
      </div>
    );
  }

  const moveSlide = (from: number, to: number) => {
    if (to < 0 || to >= activeDraft.photos.length) return;
    const nextPhotos = [...activeDraft.photos];
    const [moved] = nextPhotos.splice(from, 1);
    if (!moved) return;
    nextPhotos.splice(to, 0, moved);
    const reindexed = nextPhotos.map((p, idx) => ({
      ...p,
      orderIndex: idx,
      roleInStory: idx === 0 ? ('cover' as const) : p.roleInStory === 'cover' ? ('wildcard' as const) : p.roleInStory,
    }));
    onUpdateDraft({
      ...activeDraft,
      photos: reindexed,
      coverAssetId: reindexed[0]?.assetId ?? '',
      updatedAt: Date.now(),
    });
    if (from === 0 || to === 0) {
      onRecordFeedback({
        action: 'cover_changed',
        assetId: reindexed[0]?.assetId,
        draftId: activeDraft.draftId,
        category: reindexed[0] ? analyses.get(reindexed[0].assetId)?.category : undefined,
      });
    }
  };

  const removeSlide = (idx: number) => {
    const removed = activeDraft.photos[idx];
    if (!removed || activeDraft.photos.length <= 1) return;
    const remaining = activeDraft.photos
      .filter((_, i) => i !== idx)
      .map((p, i) => ({ ...p, orderIndex: i }));
    onUpdateDraft({
      ...activeDraft,
      photos: remaining,
      coverAssetId: remaining[0]?.assetId ?? '',
      updatedAt: Date.now(),
    });
    onRecordFeedback({
      action: 'photo_removed',
      assetId: removed.assetId,
      draftId: activeDraft.draftId,
      category: analyses.get(removed.assetId)?.category,
    });
  };

  const addAssetToCarousel = (assetId: string) => {
    if (activeDraft.photos.some((p) => p.assetId === assetId)) return;
    const preset = EDITING_PRESETS[activeDraft.editingPreset];
    const newSlide: DraftPhoto = {
      assetId,
      orderIndex: activeDraft.photos.length,
      roleInStory: 'wildcard',
      score: 0.75,
      selectionReasons: ['Manually added by you'],
      edits: { ...preset },
    };
    onUpdateDraft({
      ...activeDraft,
      photos: [...activeDraft.photos, newSlide],
      updatedAt: Date.now(),
    });
    onRecordFeedback({
      action: 'photo_added',
      assetId,
      draftId: activeDraft.draftId,
      category: analyses.get(assetId)?.category,
    });
    setShowAddPicker(false);
  };

  const updateSlideEdits = (patch: Partial<EditingParameters>) => {
    if (!activeSlide) return;
    const nextPhotos = activeDraft.photos.map((p, i) =>
      i === editingSlideIdx ? { ...p, edits: { ...p.edits, ...patch } } : p
    );
    onUpdateDraft({ ...activeDraft, photos: nextPhotos, updatedAt: Date.now() });
  };

  const applyPresetToAll = (presetId: EditingPresetId) => {
    const base = EDITING_PRESETS[presetId];
    onUpdateDraft({
      ...activeDraft,
      editingPreset: presetId,
      photos: activeDraft.photos.map((p) => ({ ...p, edits: { ...base } })),
      updatedAt: Date.now(),
    });
  };

  const handleApproveAndPrepare = async () => {
    setIsExporting(true);
    setExportStatusMsg('Rendering approved derivatives locally (never modifying originals)...');
    try {
      const slides = await prepareOrderedExportFiles(activeDraft, getSourceBlob, stripExif);
      setRenderedSlides(slides);
      const updated: CarouselDraft = {
        ...activeDraft,
        approvalStatus: 'approved',
        updatedAt: Date.now(),
      };
      onUpdateDraft(updated);
      onRecordFeedback({
        action: 'draft_approved',
        draftId: activeDraft.draftId,
        aesthetic: activeDraft.aesthetic,
      });
      setExportStatusMsg(
        `Approved & staged ${slides.length} ordered slides in Next Insta Post.${slides.length < activeDraft.photos.length ? ' (Some original files need re-selection if browser session restarted.)' : ''}`
      );
    } catch (err) {
      setExportStatusMsg(err instanceof Error ? err.message : 'Export preparation failed');
    } finally {
      setIsExporting(false);
    }
  };

  const selectedCaption = activeDraft.captions.find((c) => c.id === activeDraft.selectedCaptionId);
  const fullCaption = [
    activeDraft.customCaptionText ?? selectedCaption?.text ?? '',
    selectedCaption?.hashtags.join(' ') ?? '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {limitationNote && (
        <div className="card-elevated micro" style={{ borderColor: 'var(--warning)' }}>
          {limitationNote}
        </div>
      )}

      {/* Draft Switcher (Draft Comparison) */}
      <div className="row-between">
        <div className="row">
          {drafts.map((d, idx) => {
            const selected = d.draftId === activeDraft.draftId;
            return (
              <button
                key={d.draftId}
                className={`btn btn-sm ${selected ? 'btn-primary' : ''}`}
                onClick={() => {
                  onSelectDraft(d.draftId);
                  setRenderedSlides(null);
                  setExportStatusMsg(null);
                }}
              >
                Draft {String.fromCharCode(65 + idx)}: {d.title}
              </button>
            );
          })}
        </div>
        <button className="btn btn-sm" onClick={onRegenerateDrafts}>
          Regenerate (&lt;5s cached)
        </button>
      </div>

      {/* Sub-navigation across Draft Comparison, Carousel Editor, Photo Editor, Captions/Music, Next Insta Post */}
      <div className="row">
        {(
          [
            ['compare', 'Carousel Preview'],
            ['edit_carousel', 'Reorder & Swap'],
            ['edit_photo', 'Photo Editor'],
            ['captions', 'Captions & Music'],
            ['export', 'Next Insta Post'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            className={`pill ${subView === id ? 'pill-accent' : ''}`}
            style={{ cursor: 'pointer' }}
            onClick={() => setSubView(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {subView === 'compare' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="row-between">
            <div>
              <h3>{activeDraft.title}</h3>
              <div className="micro">
                {activeDraft.subtitle} · {activeDraft.photos.length} slides · Status:{' '}
                <strong>{activeDraft.approvalStatus.replace('_', ' ')}</strong>
              </div>
            </div>
            <div className="row">
              <button
                className="btn btn-sm"
                onClick={() => {
                  onRecordFeedback({
                    action: 'draft_rejected',
                    draftId: activeDraft.draftId,
                    aesthetic: activeDraft.aesthetic,
                  });
                  onRegenerateDrafts();
                }}
              >
                Skip / Regenerate
              </button>
              <button className="btn btn-primary btn-sm" onClick={() => setSubView('export')}>
                Approve & Export
              </button>
            </div>
          </div>

          <div className="carousel-strip">
            {activeDraft.photos.map((slide, idx) => {
              const url = getThumbUrl(slide.assetId);
              const cat = analyses.get(slide.assetId)?.category.replace(/_/g, ' ');
              return (
                <div key={slide.assetId} className="carousel-slide">
                  {url ? (
                    <img src={url} alt={`Slide ${idx + 1}`} />
                  ) : (
                    <div style={{ aspectRatio: '4/5', background: 'var(--surface-elevated)' }} />
                  )}
                  <div style={{ padding: 10 }}>
                    <div className="row-between" style={{ marginBottom: 4 }}>
                      <strong style={{ fontSize: '0.82rem' }}>
                        #{idx + 1} {idx === 0 ? 'Cover' : slide.roleInStory.replace(/_/g, ' ')}
                      </strong>
                      <span className="micro">{Math.round(slide.score * 100)}%</span>
                    </div>
                    <div className="micro">{cat}</div>
                    <div className="micro" style={{ marginTop: 4 }}>
                      {slide.selectionReasons[0]}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="card-elevated">
            <div className="micro" style={{ marginBottom: 4 }}>CREATIVE DIRECTION</div>
            <p style={{ margin: 0, fontSize: '0.9rem' }}>{activeDraft.creativeDirection}</p>
          </div>
        </div>
      )}

      {subView === 'edit_carousel' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="row-between">
            <h3>Carousel Editor</h3>
            <div className="row">
              <select
                className="input"
                style={{ width: 'auto' }}
                value={activeDraft.aesthetic}
                onChange={(e) =>
                  onUpdateDraft({
                    ...activeDraft,
                    aesthetic: e.target.value as AestheticType,
                    updatedAt: Date.now(),
                  })
                }
              >
                {ALL_AESTHETICS.map((a) => (
                  <option key={a} value={a}>
                    {AESTHETIC_METADATA[a].label}
                  </option>
                ))}
              </select>
              <button className="btn btn-sm btn-soft" onClick={() => setShowAddPicker(!showAddPicker)}>
                + Add Photo
              </button>
            </div>
          </div>

          {showAddPicker && (
            <div className="card-elevated">
              <div className="micro" style={{ marginBottom: 8 }}>SELECT AN ANALYZED PHOTO TO ADD</div>
              <div className="photo-grid">
                {assets
                  .filter((a) => !activeDraft.photos.some((p) => p.assetId === a.id))
                  .slice(0, 12)
                  .map((a) => {
                    const url = getThumbUrl(a.id);
                    return (
                      <button
                        key={a.id}
                        type="button"
                        className="photo-tile"
                        style={{ padding: 0, cursor: 'pointer' }}
                        onClick={() => addAssetToCarousel(a.id)}
                      >
                        {url && <img src={url} alt={a.fileName} />}
                        <span className="photo-badge">+ Add</span>
                      </button>
                    );
                  })}
              </div>
            </div>
          )}

          {activeDraft.photos.map((slide, idx) => {
            const url = getThumbUrl(slide.assetId);
            return (
              <div key={slide.assetId} className="row-between card-elevated" style={{ padding: 10 }}>
                <div className="row">
                  {url && (
                    <img
                      src={url}
                      alt=""
                      style={{ width: 54, height: 68, objectFit: 'cover', borderRadius: 8 }}
                    />
                  )}
                  <div>
                    <strong>
                      Slide {idx + 1} {idx === 0 ? '(Cover)' : ''}
                    </strong>
                    <div className="micro">{slide.selectionReasons.join(' · ')}</div>
                  </div>
                </div>
                <div className="row">
                  <button className="btn btn-sm" disabled={idx === 0} onClick={() => moveSlide(idx, idx - 1)}>
                    ↑
                  </button>
                  <button
                    className="btn btn-sm"
                    disabled={idx === activeDraft.photos.length - 1}
                    onClick={() => moveSlide(idx, idx + 1)}
                  >
                    ↓
                  </button>
                  {idx !== 0 && (
                    <button className="btn btn-sm" onClick={() => moveSlide(idx, 0)}>
                      Make Cover
                    </button>
                  )}
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      setEditingSlideIdx(idx);
                      setSubView('edit_photo');
                    }}
                  >
                    Edit Look
                  </button>
                  <button
                    className="btn btn-sm"
                    disabled={activeDraft.photos.length <= 1}
                    onClick={() => removeSlide(idx)}
                  >
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {subView === 'edit_photo' && activeSlide && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="row-between">
            <h3>Nondestructive Photo Editor (Slide #{editingSlideIdx + 1})</h3>
            <div className="row">
              <button
                className="btn btn-sm"
                onClick={() => setPreviewBefore(!previewBefore)}
              >
                {previewBefore ? 'Showing Original' : 'Hold/Toggle Original'}
              </button>
              <button
                className="btn btn-sm"
                onClick={() => updateSlideEdits({ ...EDITING_PRESETS.natural })}
              >
                Reset
              </button>
            </div>
          </div>

          <div className="row">
            {activeDraft.photos.map((p, idx) => (
              <button
                key={p.assetId}
                className={`pill ${idx === editingSlideIdx ? 'pill-accent' : ''}`}
                style={{ cursor: 'pointer' }}
                onClick={() => setEditingSlideIdx(idx)}
              >
                #{idx + 1}
              </button>
            ))}
          </div>

          <div className="grid-2">
            <div style={{ display: 'flex', justifyContent: 'center', background: 'var(--surface-elevated)', borderRadius: 12, padding: 10 }}>
              <img
                src={editedPreviewUrl ?? getThumbUrl(activeSlide.assetId) ?? ''}
                alt="Preview"
                style={{ maxHeight: 360, borderRadius: 8, objectFit: 'contain' }}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="row" style={{ marginBottom: 4 }}>
                {(Object.keys(EDITING_PRESETS) as EditingPresetId[]).map((preset) => (
                  <button
                    key={preset}
                    className={`btn btn-sm ${activeSlide.edits.presetId === preset ? 'btn-primary' : ''}`}
                    onClick={() => updateSlideEdits({ ...EDITING_PRESETS[preset] })}
                  >
                    {preset.replace(/_/g, ' ')}
                  </button>
                ))}
              </div>
              <button
                className="btn btn-sm btn-soft"
                onClick={() => applyPresetToAll(activeSlide.edits.presetId)}
              >
                Apply &ldquo;{activeSlide.edits.presetId}&rdquo; preset to all slides
              </button>

              {(
                [
                  ['exposure', 'Exposure', -0.6, 0.6],
                  ['contrast', 'Contrast', -0.4, 0.5],
                  ['saturation', 'Saturation', -0.6, 0.6],
                  ['highlights', 'Highlights', -0.5, 0.5],
                  ['shadows', 'Shadows', -0.4, 0.5],
                  ['temperature', 'Warmth', -0.5, 0.5],
                  ['grain', 'Film Grain', 0, 0.5],
                  ['vignette', 'Vignette', 0, 0.5],
                  ['rotationDeg', 'Horizon °', -15, 15],
                ] as const
              ).map(([field, label, min, max]) => (
                <div key={field} className="slider-row">
                  <span>{label}</span>
                  <input
                    type="range"
                    min={min}
                    max={max}
                    step={field === 'rotationDeg' ? 0.5 : 0.02}
                    value={activeSlide.edits[field]}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateSlideEdits({ [field]: val });
                      if (field === 'temperature' || field === 'contrast') {
                        onRecordFeedback({
                          action: 'edit_adjusted',
                          assetId: activeSlide.assetId,
                          draftId: activeDraft.draftId,
                          warmthDelta: field === 'temperature' ? val : undefined,
                          contrastDelta: field === 'contrast' ? val : undefined,
                        });
                      }
                    }}
                  />
                  <span className="micro">{activeSlide.edits[field].toFixed(field === 'rotationDeg' ? 1 : 2)}</span>
                </div>
              ))}

              <div className="row">
                <span className="micro">Crop Aspect:</span>
                {(['original', '4:5', '1:1', '1.91:1'] as const).map((aspect) => (
                  <button
                    key={aspect}
                    className={`pill ${activeSlide.edits.cropAspect === aspect ? 'pill-accent' : ''}`}
                    style={{ cursor: 'pointer' }}
                    onClick={() => updateSlideEdits({ cropAspect: aspect })}
                  >
                    {aspect}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {subView === 'captions' && (
        <div className="grid-2">
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3>Caption Studio</h3>
            {activeDraft.captions.map((c) => (
              <div
                key={c.id}
                onClick={() => {
                  onUpdateDraft({
                    ...activeDraft,
                    selectedCaptionId: c.id,
                    customCaptionText: undefined,
                    updatedAt: Date.now(),
                  });
                  onRecordFeedback({
                    action: 'caption_selected',
                    draftId: activeDraft.draftId,
                    captionTone: c.tone,
                  });
                }}
                className="card-elevated"
                style={{
                  cursor: 'pointer',
                  borderColor: activeDraft.selectedCaptionId === c.id ? 'var(--accent)' : 'var(--border)',
                }}
              >
                <div className="row-between">
                  <span className="pill">{c.tone.replace(/_/g, ' ')}</span>
                  <span className="micro">{Math.round(c.confidence * 100)}% fit</span>
                </div>
                <p style={{ margin: '8px 0 4px' }}>{c.text || '(No caption — photo-only post)'}</p>
                {c.hashtags.length > 0 && <div className="micro">{c.hashtags.join(' ')}</div>}
              </div>
            ))}
            <label>
              <span className="micro">Edit Selected Caption</span>
              <textarea
                rows={3}
                value={activeDraft.customCaptionText ?? selectedCaption?.text ?? ''}
                onChange={(e) =>
                  onUpdateDraft({
                    ...activeDraft,
                    customCaptionText: e.target.value,
                    updatedAt: Date.now(),
                  })
                }
              />
            </label>
            <button
              className="btn btn-primary btn-sm"
              onClick={async () => {
                await navigator.clipboard.writeText(fullCaption);
                setExportStatusMsg('Caption copied to clipboard.');
              }}
            >
              One-Tap Copy Caption
            </button>
          </div>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3>Music Suggestions</h3>
            <p className="micro" style={{ margin: 0 }}>
              Metadata only — no copyrighted audio downloaded. Search inside Instagram Audio when posting.
            </p>
            {activeDraft.musicSuggestions.map((m) => (
              <div key={m.id} className="card-elevated row-between">
                <div>
                  <strong>{m.title}</strong>
                  <div className="micro">
                    {m.artist} · {m.mood} ({m.bpmRange})
                  </div>
                </div>
                <button
                  className="btn btn-sm"
                  onClick={() => navigator.clipboard.writeText(`${m.title} - ${m.artist}`)}
                >
                  Copy
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {subView === 'export' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="row-between">
            <div>
              <h3>Next Insta Post — Approval & Handoff</h3>
              <p className="muted" style={{ margin: '4px 0 0' }}>
                Originals are never altered or uploaded. Approve explicitly to render ordered carousel files.
              </p>
            </div>
            <span className="pill pill-success">{activeDraft.approvalStatus.replace(/_/g, ' ')}</span>
          </div>

          <label className="row" style={{ gap: 8 }}>
            <input
              type="checkbox"
              checked={stripExif}
              onChange={(e) => setStripExif(e.target.checked)}
            />
            <span>Strip GPS & EXIF camera metadata from exported derivatives (Recommended)</span>
          </label>

          <div className="row">
            <button
              className="btn btn-primary"
              disabled={isExporting}
              onClick={handleApproveAndPrepare}
            >
              {isExporting ? 'Preparing...' : '1. Approve & Stage Next Insta Post'}
            </button>

            {renderedSlides && renderedSlides.length > 0 && (
              <>
                <button
                  className="btn btn-soft"
                  onClick={async () => {
                    await downloadOrderedZip(activeDraft, renderedSlides);
                    const rec = buildExportRecord(activeDraft, renderedSlides, false, stripExif);
                    onExportCompleted(rec, 'exported');
                  }}
                >
                  2. Download Ordered ZIP ({renderedSlides.length} photos)
                </button>
                <button
                  className="btn"
                  onClick={async () => {
                    const res = await shareCarouselNatively(renderedSlides, fullCaption);
                    if (res === 'shared') {
                      const rec = buildExportRecord(activeDraft, renderedSlides, true, stripExif);
                      onExportCompleted(rec, 'handed_off');
                      setExportStatusMsg('Shared via device Share Sheet!');
                    } else if (res === 'unsupported') {
                      setExportStatusMsg('Multi-file Share Sheet is unavailable in this browser; use Ordered ZIP or individual downloads below.');
                    }
                  }}
                >
                  Share Sheet Handoff
                </button>
              </>
            )}
          </div>

          {exportStatusMsg && <div className="card-elevated micro">{exportStatusMsg}</div>}

          {renderedSlides && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="micro">ORDERED CAROUSEL FILES (INDIVIDUAL SAVE & INSTAGRAM ORDER GUIDE)</div>
              {renderedSlides.map((s, idx) => (
                <div key={s.filename} className="row-between card-elevated" style={{ padding: 10 }}>
                  <span>
                    <strong>#{idx + 1}</strong> {s.filename} ({Math.round(s.blob.size / 1024)} KB)
                  </span>
                  <button
                    className="btn btn-sm"
                    onClick={() => triggerBrowserDownload(s.blob, s.filename)}
                  >
                    Save Photo
                  </button>
                </div>
              ))}
              <div className="row-between" style={{ paddingTop: 8 }}>
                <span className="micro">
                  Finished posting in Instagram? Confirm to help &ldquo;Don&apos;t repeat my last post&rdquo; track these assets.
                </span>
                <button
                  className="btn btn-sm btn-primary"
                  onClick={() => {
                    const rec = buildExportRecord(activeDraft, renderedSlides, true, stripExif);
                    onExportCompleted(rec, 'published_confirmed');
                    onRecordFeedback({
                      action: 'published_confirmed',
                      draftId: activeDraft.draftId,
                      aesthetic: activeDraft.aesthetic,
                    });
                    setExportStatusMsg('Marked as published! These photos are now protected from repeating.');
                  }}
                >
                  Mark Published in Instagram
                </button>
              </div>
            </div>
          )}

          <p className="micro" style={{ margin: 0 }}>
            PWA Limitation Note: Browser web apps cannot directly create a native Apple Photos album or invoke private Instagram publishing APIs. Download the ordered files or use Share Sheet, copy the caption, and select slides 01..{String(activeDraft.photos.length).padStart(2, '0')} in Instagram.
          </p>
        </div>
      )}
    </div>
  );
};
