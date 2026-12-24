/** Bounded grayscale candidate for a failed/low-confidence read. Never mutates the source. */
export async function prepareOcrRetry(file: File) {
  const bitmap=await createImageBitmap(file,{imageOrientation:"from-image"});
  try {
    if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>32_000_000)throw Error("Unsupported dimensions");
    const scale=Math.min(1,2200/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    try {
      const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)throw Error("Image processing unavailable");
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
      for(let i=0;i<pixels.data.length;i+=4){const y=.2126*pixels.data[i]+.7152*pixels.data[i+1]+.0722*pixels.data[i+2];pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=y;}
      ctx.putImageData(pixels,0,0);const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error("Encoding failed")),"image/png"));
      return {file:new File([blob],"ocr-retry.png",{type:"image/png"}),width:canvas.width,height:canvas.height};
    }finally{canvas.width=0;canvas.height=0;}
  }finally{bitmap.close();}
}
