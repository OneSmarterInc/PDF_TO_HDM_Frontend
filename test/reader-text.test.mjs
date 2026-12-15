import test from 'node:test';
import assert from 'node:assert/strict';
import {readerText} from '../src/reader-text.js';

test('reader labels stay consistent in old comparisons, notices and progress',()=>{
 assert.equal(readerText('RapidOCR and Tesseract disagree'), 'Reader 1 and Reader 2 disagree');
 assert.equal(readerText('Checking with Tesseract.js and Rapid OCR'), 'Checking with Reader 2 and Reader 1');
 assert.equal(readerText('Server model (OvisOCR3)'), 'Server model');
 assert.equal(readerText('OvisOCR3'), 'Server model');
});
test('provider choices and unrelated text are preserved',()=>{
 for(const text of ['Gemini','Claude','OpenAI','Checking fields',undefined])assert.equal(readerText(text),text);
});
