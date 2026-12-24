export type SourceFitMode = "page" | "width" | "focus" | "manual";
/** Display-only scaling in original-image pixels. Source geometry is never rewritten. */
export function sourceZoom(mode:SourceFitMode,natural:{width:number;height:number},viewport:{width:number;height:number},manual=100){
 if(!natural.width||!natural.height||!viewport.width||!viewport.height)return 100;
 const width=Math.min(1,viewport.width/natural.width);
 if(mode==="manual")return Math.max(5,Math.min(500,manual));
 const scale=mode==="page"?Math.min(width,viewport.height/natural.height):mode==="focus"?Math.min(1,width*2):width;
 return Math.max(1,Math.floor(scale*100));
}

/** Map an already-associated PDF value span through its captured render transform. */
export function pdfValueBox(span:{x:number;y:number;width:number;height:number},transform:readonly number[]){
 if(transform.length!==6||![...transform,span.x,span.y,span.width,span.height].every(Number.isFinite)||span.width<=0||span.height<=0)return undefined;
 const [a,b,c,d,e,f]=transform;
 const points=[[span.x,span.y],[span.x+span.width,span.y],[span.x,span.y+span.height],[span.x+span.width,span.y+span.height]].map(([x,y])=>({x:a*x+c*y+e,y:b*x+d*y+f}));
 return {x0:Math.min(...points.map(p=>p.x)),y0:Math.min(...points.map(p=>p.y)),x1:Math.max(...points.map(p=>p.x)),y1:Math.max(...points.map(p=>p.y))};
}
