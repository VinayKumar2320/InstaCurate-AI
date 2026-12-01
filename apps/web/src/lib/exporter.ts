import JSZip from 'jszip';
import type { CarouselDraft, ExportRecord } from '@instacurate/shared-schemas';
import { CURRENT_SCHEMA_VERSION } from '@instacurate/shared-schemas';
import { renderEditedBlob } from './photoEditor.js';

export interface RenderedCarouselSlide {
  assetId: string;
  filename: string;
  blob: Blob;
  roleInStory: string;
}

export async function prepareOrderedExportFiles(
  draft: CarouselDraft,
  getSourceBlob: (assetId: string) => Promise<Blob | undefined>,
  stripExif: boolean
): Promise<RenderedCarouselSlide[]> {
  const sorted = [...draft.photos].sort((a, b) => a.orderIndex - b.orderIndex);
  const slides: RenderedCarouselSlide[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const slide = sorted[i]!;
    const src = await getSourceBlob(slide.assetId);
    if (!src) continue;
    const edits = { ...slide.edits, stripExifOnExport: stripExif };
    const rendered = await renderEditedBlob(src, edits, 2048, 0.93);
    const num = String(i + 1).padStart(2, '0');
    slides.push({
      assetId: slide.assetId,
      filename: `${num}_${slide.roleInStory}.jpg`,
      blob: rendered,
      roleInStory: slide.roleInStory,
    });
  }

  return slides;
}

export async function downloadOrderedZip(
  draft: CarouselDraft,
  slides: RenderedCarouselSlide[]
): Promise<void> {
  const zip = new JSZip();
  const folder = zip.folder('Next Insta Post');
  if (!folder) return;

  for (const s of slides) {
    folder.file(s.filename, s.blob);
  }

  const captionObj = draft.captions.find((c) => c.id === draft.selectedCaptionId);
  const captionText = draft.customCaptionText ?? captionObj?.text ?? '';
  const hashtags = captionObj?.hashtags.join(' ') ?? '';
  const readme = [
    `InstaCurate AI — Next Insta Post`,
    `Draft: ${draft.title} (${draft.aesthetic})`,
    `Carousel Order:`,
    ...slides.map((s, idx) => `  ${idx + 1}. ${s.filename} (${s.roleInStory})`),
    ``,
    `Caption:`,
    captionText,
    hashtags,
    ``,
    `Music Suggestions:`,
    ...draft.musicSuggestions.map((m) => `  - ${m.title} — ${m.artist} (${m.mood})`),
  ].join('\n');

  folder.file('00_CAPTION_AND_ORDER.txt', readme);
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerBrowserDownload(zipBlob, `Next_Insta_Post_${draft.aesthetic}.zip`);
}

export function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function shareCarouselNatively(
  slides: RenderedCarouselSlide[],
  captionText: string
): Promise<'shared' | 'unsupported' | 'cancelled'> {
  if (typeof navigator === 'undefined' || !navigator.share) return 'unsupported';
  const files = slides.map((s) => new File([s.blob], s.filename, { type: 'image/jpeg' }));
  if (navigator.canShare && !navigator.canShare({ files })) {
    return 'unsupported';
  }
  try {
    await navigator.share({
      title: 'Next Insta Post — InstaCurate AI',
      text: captionText,
      files,
    });
    return 'shared';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
    return 'unsupported';
  }
}

export function buildExportRecord(
  draft: CarouselDraft,
  slides: RenderedCarouselSlide[],
  captionCopied: boolean,
  exifStripped: boolean
): ExportRecord {
  return {
    exportId: `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    draftId: draft.draftId,
    collectionName: 'Next Insta Post',
    exportedAssetIds: slides.map((s) => s.assetId),
    orderedFilenames: slides.map((s) => s.filename),
    captionCopied,
    exifStripped,
    exportedAt: Date.now(),
    targetPlatform: 'web',
  };
}
