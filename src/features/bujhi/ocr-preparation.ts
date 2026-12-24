export type PreparedOcr = {file:File; width:number;height:number;sourceWidth:number;sourceHeight:number;scale:number;left:number;top:number;angle:number; columns:{left:number;top:number;width:number;height:number}[]};
export function originalOcrBox(box:{x0:number;y0:number;x1:number;y1:number},transform:Omit<PreparedOcr,"file"|"columns">){
 const radians=transform.angle*Math.PI/180,cos=Math.cos(radians),sin=Math.sin(radians);
 const points=[[box.x0,box.y0],[box.x1,box.y0],[box.x0,box.y1],[box.x1,box.y1]].map(([x,y])=>{x-=transform.width/2;y-=transform.height/2;return {x:(cos*x+sin*y)/transform.scale+transform.sourceWidth/2+transform.left,y:(-sin*x+cos*y)/transform.scale+transform.sourceHeight/2+transform.top};});
 return {x0:Math.max(0,Math.min(...points.map(p=>p.x))),y0:Math.max(0,Math.min(...points.map(p=>p.y))),x1:Math.max(...points.map(p=>p.x)),y1:Math.max(...points.map(p=>p.y))};
}
/** Bounded ink boundary/skew analysis. Only blank outer margins are removed, never source data. */
export async function prepareDocumentOcr(file:File):Promise<PreparedOcr> {
 const bitmap=await createImageBitmap(file,{imageOrientation:"from-image"});
 try {
  if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>32_000_000)throw Error("Unsupported image dimensions");
  const sample=document.createElement("canvas");const s=Math.min(1,900/Math.max(bitmap.width,bitmap.height));sample.width=Math.max(1,Math.round(bitmap.width*s));sample.height=Math.max(1,Math.round(bitmap.height*s));
  const ctx=sample.getContext("2d",{willReadFrequently:true});if(!ctx)throw Error("Image preparation unavailable");ctx.drawImage(bitmap,0,0,sample.width,sample.height);
  const pixels=ctx.getImageData(0,0,sample.width,sample.height).data;const points:{x:number;y:number}[]=[];
  let x0=sample.width,y0=sample.height,x1=0,y1=0;
  const histogram=new Uint32Array(sample.width);
  for(let y=2;y<sample.height-2;y++)for(let x=2;x<sample.width-2;x++){const i=(y*sample.width+x)*4;const gray=.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2];if(gray<115){histogram[x]++;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);if((x+y)%3===0)points.push({x,y});}}
  let angle=0;const score=(degrees:number)=>{const bins=new Uint32Array(sample.height+sample.width);const sin=Math.sin(degrees*Math.PI/180);for(const p of points){const row=Math.round(p.y+p.x*sin)+Math.floor(sample.width/2);if(row>=0&&row<bins.length)bins[row]++;}return bins.reduce((sum,n)=>sum+n*n,0);};const base=score(0);let best=base;
  if(points.length>100)for(let d=-3;d<=3;d+=.5){const value=score(d);if(value>best*1.02){best=value;angle=d;}}if(best<base*1.18)angle=0;
  // For dark surrounds or uncertain edges retain the entire source.
  const hasBoundary=x1>x0&&y1>y0&&x1-x0>sample.width*.25&&y1-y0>sample.height*.08;
  const padding=18;const left=hasBoundary?Math.max(0,Math.floor((x0-padding)/s)):0;const top=hasBoundary?Math.max(0,Math.floor((y0-padding)/s)):0;
  const right=hasBoundary?Math.min(bitmap.width,Math.ceil((x1+padding)/s)):bitmap.width;const bottom=hasBoundary?Math.min(bitmap.height,Math.ceil((y1+padding)/s)):bitmap.height;
  const sourceWidth=right-left,sourceHeight=bottom-top;
  const scale=Math.min(2.5,3000/Math.max(sourceWidth,sourceHeight),Math.sqrt(12_000_000/(sourceWidth*sourceHeight)));
  const drawWidth=sourceWidth*scale,drawHeight=sourceHeight*scale;const radians=angle*Math.PI/180;
  const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.ceil(drawWidth*Math.cos(radians)+drawHeight*Math.abs(Math.sin(radians))));canvas.height=Math.max(1,Math.ceil(drawHeight*Math.cos(radians)+drawWidth*Math.abs(Math.sin(radians))));const out=canvas.getContext("2d",{willReadFrequently:true});if(!out)throw Error("Image preparation unavailable");out.fillStyle="white";out.fillRect(0,0,canvas.width,canvas.height);out.save();out.translate(canvas.width/2,canvas.height/2);out.rotate(radians);out.drawImage(bitmap,left,top,sourceWidth,sourceHeight,-drawWidth/2,-drawHeight/2,drawWidth,drawHeight);out.restore();
  const data=out.getImageData(0,0,canvas.width,canvas.height);
  for(let i=0;i<data.data.length;i+=4){let y=.2126*data.data[i]+.7152*data.data[i+1]+.0722*data.data[i+2];y=Math.max(0,Math.min(255,(y-128)*1.08+128));data.data[i]=data.data[i+1]=data.data[i+2]=y;}out.putImageData(data,0,0);
  // Detect a sustained low-ink gutter between 40% and 60%; headings may cross it.
  let gutter=-1,minInk=Infinity;for(let x=Math.floor(sample.width*.4);x<sample.width*.6;x++){let ink=0;for(let offset=-4;offset<=4;offset++)ink+=histogram[x+offset]??0;if(ink<minInk){minInk=ink;gutter=x;}}
  const split=(gutter/s-left)*scale;const columns:PreparedOcr["columns"]=[];
  if(minInk<sample.height*.3 && split>canvas.width*.32 && split<canvas.width*.68 && sourceWidth>sourceHeight*.45){const margin=Math.round(canvas.height*.12);columns.push({left:0,top:margin,width:Math.round(split),height:canvas.height-margin},{left:Math.round(split),top:margin,width:canvas.width-Math.round(split),height:canvas.height-margin});}
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error("Image preparation failed")),"image/png"));const result={file:new File([blob],"prepared-local.png",{type:"image/png"}),width:canvas.width,height:canvas.height,sourceWidth,sourceHeight,scale,left,top,angle,columns};canvas.width=0;canvas.height=0;sample.width=0;sample.height=0;return result;
 }finally{bitmap.close();}
}
