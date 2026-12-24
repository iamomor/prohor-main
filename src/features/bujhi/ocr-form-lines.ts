type Line={text:string;confidence:number;bbox:{x0:number;y0:number;x1:number;y1:number};words:{text:string;confidence:number}[]};
/** Only join a colon-terminated label to the immediately lower aligned line.
 * A competing label, wide gap or second column prevents the association.
 */
export function assembleFormLines(lines:Line[]) {
 const ordered=[...lines].sort((a,b)=>a.bbox.y0-b.bbox.y0||a.bbox.x0-b.bbox.x0);
 const consumed=new Set<Line>();const output:{text:string;confidence:number;location:{box:Line["bbox"]}}[]=[];
 for(const line of ordered){if(consumed.has(line))continue;const text=line.text.trim();if(!text)continue;
  const confidence=(item:Line)=>Math.min(item.confidence,...item.words.filter(w=>/[\p{L}\p{N}]/u.test(w.text)).map(w=>w.confidence));
  const height=Math.max(8,line.bbox.y1-line.bbox.y0);
  const below=ordered.filter(other=>other!==line&&!consumed.has(other)&&other.bbox.y0>=line.bbox.y1-2&&other.bbox.y0-line.bbox.y1<height*4&&Math.abs(other.bbox.x0-line.bbox.x0)<height*2.5).sort((a,b)=>a.bbox.y0-b.bbox.y0)[0];
  if(/:\s*$/.test(text)&&below&&!/:/.test(below.text)&&below.bbox.x1<line.bbox.x0+height*32){consumed.add(below);output.push({text:text+" "+below.text.trim(),confidence:Math.min(confidence(line),confidence(below)),location:{box:{x0:Math.min(line.bbox.x0,below.bbox.x0),y0:line.bbox.y0,x1:Math.max(line.bbox.x1,below.bbox.x1),y1:below.bbox.y1}}});}
  else output.push({text,confidence:confidence(line),location:{box:line.bbox}});
 }
 return output;
}
