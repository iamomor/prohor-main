/** Local, advisory photo checks and reversible OCR preparation. No image is uploaded. */
export type PhotoQuality = { width: number; height: number; concerns: Array<"resolution" | "dark" | "bright" | "contrast" | "blur"> };
export type PhotoAdjustment = { turns: number; crop: boolean };

const MAX_PIXELS = 32_000_000;

export async function inspectPhoto(file: File): Promise<PhotoQuality> {
  // createImageBitmap applies EXIF orientation in modern browsers. Rendering from this
  // decoded bitmap avoids applying the orientation a second time.
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > MAX_PIXELS) throw new Error("unsafe dimensions");
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("canvas unavailable");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let sum = 0, sum2 = 0, edges = 0, edgeCount = 0, darkPixels = 0, lightPixels = 0;
    const luminance = new Float32Array(canvas.width * canvas.height);
    for (let i = 0; i < luminance.length; i++) {
      const j = i * 4;
      const y = .2126 * pixels[j] + .7152 * pixels[j + 1] + .0722 * pixels[j + 2];
      luminance[i] = y; sum += y; sum2 += y * y;
      if (y < 100) darkPixels++;
      if (y > 210) lightPixels++;
    }
    for (let y = 1; y < canvas.height - 1; y++) for (let x = 1; x < canvas.width - 1; x++) {
      const i = y * canvas.width + x;
      edges += Math.abs(4 * luminance[i] - luminance[i - 1] - luminance[i + 1] - luminance[i - canvas.width] - luminance[i + canvas.width]);
      edgeCount++;
    }
    const mean = sum / luminance.length;
    const deviation = Math.sqrt(Math.max(0, sum2 / luminance.length - mean * mean));
    const concerns: PhotoQuality["concerns"] = [];
    if (Math.min(bitmap.width, bitmap.height) < 800) concerns.push("resolution");
    const darkShare = darkPixels / luminance.length;
    const lightShare = lightPixels / luminance.length;
    if (mean < 65 && lightShare < .02) concerns.push("dark");
    if (mean > 235 && darkShare < .002) concerns.push("bright");
    if (deviation < 24 && darkShare < .002 && mean >= 65 && mean <= 235) concerns.push("contrast");
    // Only flag blur when the image has enough tonal range for an edge check.
    if (deviation >= 24 && darkShare > .01 && edges / Math.max(1, edgeCount) < 3) concerns.push("blur");
    return { width: bitmap.width, height: bitmap.height, concerns };
  } finally { bitmap.close(); }
}

export async function preparePhoto(file: File, adjustment: PhotoAdjustment): Promise<File> {
  if (adjustment.turns % 4 === 0 && !adjustment.crop) return file;
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const margin = adjustment.crop ? 0.05 : 0;
    const sx = Math.round(bitmap.width * margin), sy = Math.round(bitmap.height * margin);
    const sw = bitmap.width - sx * 2, sh = bitmap.height - sy * 2;
    const quarter = adjustment.turns % 2 !== 0;
    const canvas = document.createElement("canvas");
    canvas.width = quarter ? sh : sw; canvas.height = quarter ? sw : sh;
    if (canvas.width * canvas.height > MAX_PIXELS) throw new Error("unsafe dimensions");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas unavailable");
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate(adjustment.turns * Math.PI / 2);
    context.drawImage(bitmap, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("encoding failed")), "image/png"));
    return new File([blob], "report-for-reading.png", { type: "image/png" });
  } finally { bitmap.close(); }
}
