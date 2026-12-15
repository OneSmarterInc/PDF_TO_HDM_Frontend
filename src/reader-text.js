// Translate presentation strings only. Keep source readings and reader IDs intact.
export function readerText(text){
 if(typeof text!=='string')return text;
 return text
  .replace(/\b(?:Server model\s*\(\s*OvisOCR3\s*\)|OvisOCR3\b)/gi,'Server model')
  .replace(/\bRapid[ -]?OCR\b/gi,'Reader 1')
  .replace(/\bTesseract(?:\.js)?\b/gi,'Reader 2');
}
