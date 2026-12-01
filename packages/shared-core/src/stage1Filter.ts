import type { PhotoAssetReference } from '@instacurate/shared-schemas';

export interface Stage1FilterOutcome {
  assetId: string;
  excluded: boolean;
  reason?: 'screenshot' | 'too_small' | 'document_like' | 'unsupported_media' | 'burst_duplicate';
}

const SCREENSHOT_NAME_REGEX = /^(screenshot|screen[_ -]?shot|img_e?\d+.*png|captura|bildschirmfoto|capture d'écran)/i;
const DOCUMENT_NAME_REGEX = /^(scan|doc|receipt|invoice|ticket|boarding|pdf_page|camscanner)/i;

const SUPPORTED_MIME_PREFIXES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/avif'];

export function evaluateStage1Metadata(
  asset: PhotoAssetReference,
  alreadyAnalyzedIds?: ReadonlySet<string>
): { skipAlreadyAnalyzed: boolean; filter: Stage1FilterOutcome } {
  if (alreadyAnalyzedIds?.has(asset.id)) {
    return {
      skipAlreadyAnalyzed: true,
      filter: { assetId: asset.id, excluded: false },
    };
  }

  if (
    asset.mediaType !== 'image' ||
    !SUPPORTED_MIME_PREFIXES.some((prefix) => asset.mimeType.toLowerCase().startsWith(prefix))
  ) {
    return {
      skipAlreadyAnalyzed: false,
      filter: { assetId: asset.id, excluded: true, reason: 'unsupported_media' },
    };
  }

  const minDim = Math.min(asset.width, asset.height);
  const maxDim = Math.max(asset.width, asset.height);
  if (minDim > 0 && (minDim < 320 || maxDim < 480)) {
    return {
      skipAlreadyAnalyzed: false,
      filter: { assetId: asset.id, excluded: true, reason: 'too_small' },
    };
  }

  if (
    SCREENSHOT_NAME_REGEX.test(asset.fileName) ||
    asset.albumNames.some((name) => name.toLowerCase().includes('screenshot'))
  ) {
    return {
      skipAlreadyAnalyzed: false,
      filter: { assetId: asset.id, excluded: true, reason: 'screenshot' },
    };
  }

  if (DOCUMENT_NAME_REGEX.test(asset.fileName)) {
    return {
      skipAlreadyAnalyzed: false,
      filter: { assetId: asset.id, excluded: true, reason: 'document_like' },
    };
  }

  return {
    skipAlreadyAnalyzed: false,
    filter: { assetId: asset.id, excluded: false },
  };
}
