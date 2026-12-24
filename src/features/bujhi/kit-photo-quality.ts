import { inspectPhoto, type PhotoQuality } from "./image-preprocess";
export type KitPhotoQuality = PhotoQuality & { possibleGlare: boolean; possibleClipping: boolean; possibleShadow: boolean };
export function assessKitPixels(data: Uint8ClampedArray, width: number, height: number) {
  let bright = 0, dark = 0, borderDark = 0, border = 0;
  const sums=[0,0,0,0],counts=[0,0,0,0];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    const value = (data[i] + data[i + 1] + data[i + 2]) / 3;
    const quadrant=(y>=height/2?2:0)+(x>=width/2?1:0);sums[quadrant]+=value;counts[quadrant]++;
    if (value > 248) bright++;
    if (value < 90) dark++;
    if (x < 3 || y < 3 || x >= width - 3 || y >= height - 3) { border++; if (value < 90) borderDark++; }
  }
  const means=sums.map((sum,index)=>sum/Math.max(1,counts[index]));
  return { possibleShadow:Math.max(...means)-Math.min(...means)>85, possibleGlare: bright / (width * height) > 0.04 && dark / (width * height) > 0.01, possibleClipping: borderDark / border > 0.2 };
}
/** General pixel heuristics. A white housing or dark background can trigger them. */
export async function inspectKitPhoto(file: File): Promise<KitPhotoQuality> {
  const quality = await inspectPhoto(file);
  const scale = Math.min(1, 128 / quality.width, 256 / quality.height);
  const bitmap = await createImageBitmap(file, { resizeWidth: Math.max(1,Math.round(quality.width*scale)), resizeHeight: Math.max(1,Math.round(quality.height*scale)), imageOrientation:"from-image" });
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Image inspection unavailable");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const advice = assessKitPixels(data,canvas.width,canvas.height);
    canvas.width = 0; canvas.height = 0;
    return { ...quality, ...advice };
  } finally { bitmap.close(); }
}
