/** Administrative identifiers stay in the lossless source; they are not clinical observations. */
export function administrativeContent(label:string,value=""){
 const text=`${label} ${value}`;
 // OCR can split a printed timestamp at its colon into a false label/value.
 if(/^\d{1,4}[/-]\d{1,2}[/-]\d{1,4}\s+\d{1,2}$/u.test(label.trim())&&/^\d{1,2}\s*(?:am|pm)$/iu.test(value.trim()))return true;
 // Screenshots can contain the viewer itself. Filenames and viewer controls
 // remain in the original OCR text; they must never become observations.
 if (/(?:\bscreen\s*shot\b|\bscreenshot\b|\S+\.(?:png|jpe?g|webp|pdf)\b)/iu.test(label) || /^(?:fit\s*(?:page|width)|expand preview|back to (?:upload|bujhi|verify)|text and assistive viewing options|zoom(?:\s*\d+\s*%)?)$/iu.test(label.trim())) return true;
 const key=label.trim().replace(/[.:#]+$/u,"").replace(/\s+/g," ");
 const clinicalNarrative=/(?:findings?|impression|conclusion|recommendation|comments?|notes?|observation|মন্তব্য|পর্যবেক্ষণ)/iu.test(label);
 return (!clinicalNarrative&&/(?:https?\s*[:/]|www\s*\.|[\w.+-]+\s*@\s*[\w.-]+\.[a-z]{2,})/i.test(text))||/^(?:e[- ]?mail(?: address)?|web(?:site)?|phone(?:\s*(?:no|number))?|telephone|tel|mobile(?: no| number)?|fax|contact(?: number| details)?|patient(?:\s*(?:name|id|no|number))?|name|first\s*name|last\s*name|age(?:\s*\/\s*gender)?|gender|sex|address|signature|referred\s*by|report\s*(?:id|no|number)|registration\s*(?:id|no|number)|barcode|qr\s*code|laboratory\s*(?:name|contact)|lab\s*(?:name|contact)|নাম|ঠিকানা|ফোন)$/iu.test(key);
}
