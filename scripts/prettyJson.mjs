// Two-space indentation for JSON text, without parsing it. JSON.parse and JSON.stringify cannot do this job for the
// OpenAPI document of the API: they would write 9223372036854775807 (the biggest session number) as
// 9223372036854776000, and they would list the answers "409" before "404", because JavaScript sorts integer-like keys.
// Here every number and every key stays exactly as the API wrote it.

/** @param {string} text valid JSON, in any layout */
export function prettyJson(text) {
  let out = "";
  let depth = 0;
  let inString = false;
  let escaped = false;
  const line = () => "\n" + "  ".repeat(depth);

  for (let i = 0; i < text.length; i += 1) {
    const char = text.charAt(i);
    if (inString) {
      out += char;
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    switch (char) {
      case '"':
        inString = true;
        out += char;
        break;
      case "{":
      case "[": {
        const close = char === "{" ? "}" : "]";
        let next = i + 1;
        while (/\s/.test(text.charAt(next))) next += 1;
        if (text.charAt(next) === close) {
          out += char + close; // an empty object or list stays on one line
          i = next;
        } else {
          depth += 1;
          out += char + line();
        }
        break;
      }
      case "}":
      case "]":
        depth -= 1;
        out += line() + char;
        break;
      case ",":
        out += "," + line();
        break;
      case ":":
        out += ": ";
        break;
      case " ":
      case "\n":
      case "\r":
      case "\t":
        break;
      default:
        out += char;
    }
  }
  return out + "\n";
}
