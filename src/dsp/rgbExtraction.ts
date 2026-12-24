import { RoiExtractionResult } from './types';

/**
 * Extracts average R, G, B intensity and signal health heuristics from
 * a central Region of Interest (ROI) of a camera frame ImageData buffer.
 *
 * Privacy guarantee: operates purely in-place on transient pixel buffers
 * and returns only scalar summary numbers; no image pixels are retained.
 */
export function extractCentralRoiRgb(
  imageData: ImageData,
  roiFraction = 0.4
): RoiExtractionResult {
  const { width, height, data } = imageData;
  const clampedFraction = Math.min(0.85, Math.max(0.15, roiFraction));

  const roiWidth = Math.max(1, Math.floor(width * clampedFraction));
  const roiHeight = Math.max(1, Math.floor(height * clampedFraction));
  const startX = Math.floor((width - roiWidth) / 2);
  const startY = Math.floor((height - roiHeight) / 2);

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let saturatedCount = 0;
  let pixelCount = 0;

  for (let y = startY; y < startY + roiHeight; y++) {
    const rowOffset = y * width * 4;
    for (let x = startX; x < startX + roiWidth; x++) {
      const idx = rowOffset + x * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      sumR += r;
      sumG += g;
      sumB += b;

      // Count clipped highlights or dead-black pixels
      if ((r >= 253 && g >= 253 && b >= 253) || (r <= 2 && g <= 2 && b <= 2)) {
        saturatedCount++;
      }
      pixelCount++;
    }
  }

  const safeCount = Math.max(1, pixelCount);
  const rMean = sumR / safeCount;
  const gMean = sumG / safeCount;
  const bMean = sumB / safeCount;
  const luma = 0.299 * rMean + 0.587 * gMean + 0.114 * bMean;
  const saturationRatio = saturatedCount / safeCount;
  const redDominanceRatio = rMean / Math.max(1, (gMean + bMean) / 2);

  let lightingState: RoiExtractionResult['lightingState'] = 'ok';
  if (rMean < 28 && luma < 22) {
    lightingState = 'too-dark';
  } else if (saturationRatio > 0.72 || (rMean > 251 && gMean > 245 && bMean > 245)) {
    lightingState = 'overexposed';
  } else if (redDominanceRatio < 1.15 && rMean < 110 && gMean > 50 && bMean > 50) {
    // Typical ambient room scene rather than transilluminated fingertip tissue
    lightingState = 'no-finger';
  }

  return {
    r: rMean,
    g: gMean,
    b: bMean,
    luma,
    saturationRatio,
    redDominanceRatio,
    pixelCount: safeCount,
    roiBox: {
      x: startX,
      y: startY,
      width: roiWidth,
      height: roiHeight,
    },
    lightingState,
  };
}
