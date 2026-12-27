// Track other fences too, so a literal example inside a longer code fence stays literal.
export function* diagrams(text) {
  let fence;
  const lines = text.replaceAll("\r\n","\n").split("\n");
  for (const [index,line] of lines.entries()) {
    if (!fence) {
      const match = line.match(/^( {0,3})(\x60{3,}|~{3,})\s*(.*)$/);
      if (match) {
        fence = {start:index, indent:match[1].length, close:new RegExp("^ {0,3}"+match[2]+"+"+"\\s*$"),
          tikz:/^tikz(?:\s|$)/i.test(match[3])};
      }
    } else if (fence.close.test(line)) {
      if (fence.tikz) {
        const code = lines.slice(fence.start+1,index).map(s=>s.replace(new RegExp("^ {0,"+fence.indent+"}"),"")).join("\n");
        yield {line:fence.start+1, source:code.trim()};
      }
      fence = null;
    }
  }
  if (fence?.tikz) throw new Error("Missing closing TikZ fence at line " + (fence.start+1));
}
