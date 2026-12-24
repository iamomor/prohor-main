import { groupSourceRows, type SourceSpan } from "./source-geometry";

type Column = "label" | "value" | "unit" | "reference";
export type LabTableRow = { label: string; value: string; unit: string; reference: string; sourceText: string; line: number;valueSource?:SourceSpan };

const roles: Record<Column, RegExp> = {
  label: /^(?:parameter|investigation|test(?: name| description)?|analyte|measurement|পরীক্ষা)$/iu,
  value: /^(?:results?|value|finding|observed(?: value)?|ফলাফল)$/iu,
  unit: /^(?:units?|একক)$/iu,
  reference: /^(?:printed range|normal range|bio\.? ref\.? interval|ref\.?\s*(?:interval|range)|reference(?: interval| range)?|সীমা)$/iu,
};

function header(row: SourceSpan[]) {
  const anchors: {role:Column;x:number;center:number}[]=[];
  for(let index=0;index<row.length;){
    let found=false;
    for(let count=Math.min(3,row.length-index);count>0;count--){
      const spans=row.slice(index,index+count);
      if(spans.some((span,i)=>i>0&&span.x-(spans[i-1].x+spans[i-1].width)>span.height*2))continue;
      const role=(Object.keys(roles) as Column[]).find(key=>roles[key].test(spans.map(span=>span.text.trim()).join(" ")));
      if(role){anchors.push({role,x:spans[0].x,center:(spans[0].x+spans.at(-1)!.x+spans.at(-1)!.width)/2});index+=count;found=true;break;}
    }
    if(!found)return null;
  }
  return new Set(anchors.map(item=>item.role)).size===anchors.length&&anchors.some(item=>item.role==="label")&&anchors.some(item=>item.role==="value")?anchors:null;
}

/** Use explicit columns and row baselines. Rows without enough alignment stay in raw text. */
export function alignedLabRows(spans: SourceSpan[]) {
  const rows = groupSourceRows(spans.filter(span => span.text.trim() && Number.isFinite(span.x) && Number.isFinite(span.y)));
  const table: LabTableRow[] = [];
  const remaining: { text: string; line: number }[] = [];
  let columns: ReturnType<typeof header> = null;
  let lastY = 0;
  let unitHeading = false;
  for (const [index, row] of rows.entries()) {
    const text = row.map(span => span.text.trim()).join("  ");
    const headings = header(row);
    if (headings) {
      columns = headings;
      unitHeading = headings.some(item => item.role === "unit");
      lastY = row[0].y;
      continue;
    }
    if (!columns || lastY - row[0].y > Math.max(40, row[0].height * 6) || /^(?:notes?|remarks?|interpretation|comments?)\b/i.test(text)) {
      columns = null;
      remaining.push({ text, line: index + 1 });
      continue;
    }
    const cells: Record<Column, string> = { label: "", value: "", unit: "", reference: "" };
    const valueSpans:SourceSpan[]=[];
    let reliable = true;
    for (const span of row) {
      const column=[...columns].sort((a,b)=>Math.abs(a.x-span.x)-Math.abs(b.x-span.x))[0];
      const position=columns.indexOf(column);
      const right=position===columns.length-1?Infinity:columns[position+1].x;
      if (!column || span.x+span.width>right+Math.max(3,span.height/2)) {
        reliable = false;
        break;
      }
      cells[column.role] += (cells[column.role] ? " " : "") + span.text.trim();
      if(column.role==="value")valueSpans.push(span);
    }
    if (!reliable || !cells.label || (!cells.value && !cells.unit && !cells.reference)) {
      remaining.push({ text, line: index + 1 });
      // A label-only section heading can occur inside one table (for example
      // differential counts). It is not a result, and does not erase its headers.
      if(row.length===1&&(!/[\p{L}]/u.test(text)||/\d/.test(text)))columns=null;
      continue;
    }
    lastY = row[0].y;
    // A two-column table can preserve its value, but it has no separately printed unit.
    const first=valueSpans[0],last=valueSpans.at(-1);
    const valueSource=first&&last?{...first,text:cells.value,width:last.x+last.width-first.x,height:Math.max(...valueSpans.map(span=>span.height))}:undefined;
    table.push({ ...cells, unit: unitHeading ? cells.unit : "", sourceText: text, line: index + 1,valueSource });
  }
  return { table, remaining };
}
