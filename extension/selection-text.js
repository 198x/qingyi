import { UserError } from "./engine.js";

// Bound each request to the same size as a paragraph in the page reader.
export function selectionChunks(text) {
  if (text.length > 100000) throw new UserError("选区超过 10 万字符，请分段选择");
  const chunks = [];
  for (let start = 0; start < text.length;) {
    let end = Math.min(text.length, start + 2800);
    if (end < text.length) {
      const tail = text.slice(start + 1400, end);
      const natural = Math.max(tail.lastIndexOf("\n"), tail.lastIndexOf(". "), tail.lastIndexOf("? "), tail.lastIndexOf("! "));
      const cut = natural >= 0 ? natural : tail.lastIndexOf(" ");
      if (cut >= 0) end = start + 1400 + cut + 1;
      if (/[\uD800-\uDBFF]/.test(text[end - 1])) end--;
    }
    const part = text.slice(start, end).trim();
    if (part) chunks.push(part);
    start = end;
  }
  return chunks;
}
