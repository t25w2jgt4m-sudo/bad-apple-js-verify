/**
 * Categorized, Exact-Length JavaScript Statement Pools + VS Code Dark+ Syntax Metadata.
 *
 * Every statement in this bank is verified at module load time to satisfy:
 *  1. Strictly printable non-space ASCII (0x21..0x7E) — ZERO whitespace inside statements.
 *  2. Semicolon-terminated (ends with ';') and contains no '//' or '/*' comment sequences.
 *  3. Compiles and executes cleanly under `new Function('n','h','b','f','p', code)`
 *     while keeping `n` and `h` finite integers and `b` a string.
 */

export const SYNTAX_PALETTE = [
  "#1E1E1E", // 0: Background (whitespace 0x20)
  "#C586C0", // 1: Control keywords (if, else, for, while, do, try, catch, switch, case, default, return)
  "#569CD6", // 2: Operator/decl keywords (void, typeof, new, true, false)
  "#4EC9B0", // 3: Built-in classes/namespaces (Math, Number, String, Array, Object, Boolean)
  "#DCDCAA", // 4: Functions & methods (imul, clz32, abs, max, min, map, filter, reduce, etc.)
  "#9CDCFE", // 5: Parameters, variables & properties (n, h, b, f, p, x, a, c, e, length, PI)
  "#B5CEA8", // 6: Numeric & hex literals (0, 1, 31, 16777619, 0x811c9dc5)
  "#CE9178", // 7: String literals ("#", "-", "bad_apple", "silhouette")
  "#D4D4D4", // 8: Operators & punctuation (+, -, ^, =, ;, ., ,, ?, :)
  "#FFD700"  // 9: Brackets & parens ((, ), [, ], {, }) — VS Code Bracket Pair Gold
];

const CONTROL_KW = new Set([
  "if", "else", "for", "while", "do", "try", "catch", "switch", "case", "default", "return"
]);
const OP_KW = new Set(["void", "typeof", "new", "in", "of"]);
const BUILTINS = new Set(["Math", "Number", "String", "Array", "Object", "Boolean"]);
const BRACKETS = new Set(["(", ")", "[", "]", "{", "}"]);

/**
 * Lightweight lexical colorizer producing a Uint8Array of palette indices (1..9)
 * matching each character of a whitespace-free JS statement.
 * @param {string} code
 * @returns {Uint8Array}
 */
export function tokenizeSyntaxColors(code) {
  const len = code.length;
  const out = new Uint8Array(len);
  let i = 0;

  while (i < len) {
    const ch = code[i];
    const cc = code.charCodeAt(i);

    // String literal "..." or '...'
    if (ch === '"' || ch === "'") {
      const quote = ch;
      out[i++] = 7;
      while (i < len) {
        out[i] = 7;
        if (code[i] === "\\" && i + 1 < len) {
          i++;
          out[i] = 7;
        } else if (code[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    // Hex or decimal numeric literal
    if (cc >= 48 && cc <= 57) {
      if (ch === "0" && (code[i + 1] === "x" || code[i + 1] === "X")) {
        out[i++] = 6;
        out[i++] = 6;
        while (i < len && /[0-9a-fA-F]/.test(code[i])) {
          out[i++] = 6;
        }
      } else {
        while (i < len && /[0-9.]/.test(code[i])) {
          out[i++] = 6;
        }
      }
      continue;
    }

    // Identifier / keyword
    if ((cc >= 65 && cc <= 90) || (cc >= 97 && cc <= 122) || ch === "_" || ch === "$") {
      const start = i;
      i++;
      while (i < len) {
        const c2 = code.charCodeAt(i);
        if (
          (c2 >= 65 && c2 <= 90) ||
          (c2 >= 97 && c2 <= 122) ||
          (c2 >= 48 && c2 <= 57) ||
          code[i] === "_" ||
          code[i] === "$"
        ) {
          i++;
        } else {
          break;
        }
      }
      const word = code.slice(start, i);
      let color = 5; // variable / parameter / property
      if (CONTROL_KW.has(word)) {
        color = 1;
      } else if (OP_KW.has(word)) {
        color = 2;
      } else if (BUILTINS.has(word)) {
        color = 3;
      } else if (i < len && code[i] === "(") {
        color = 4; // method or function call
      }
      out.fill(color, start, i);
      continue;
    }

    // Brackets vs operators/punctuation
    out[i] = BRACKETS.has(ch) ? 9 : 8;
    i++;
  }

  return out;
}

/**
 * Curated whitespace-free, semicolon-terminated statement definitions spanning L = 1..40.
 */
const RAW_STATEMENTS = [
  // L = 1
  { code: ";", cat: "punct" },

  // L = 2
  { code: "n;", cat: "expr" },
  { code: "h;", cat: "expr" },
  { code: "f;", cat: "expr" },
  { code: "p;", cat: "expr" },
  { code: "b;", cat: "expr" },
  { code: "1;", cat: "expr" },
  { code: "0;", cat: "expr" },

  // L = 3
  { code: "+n;", cat: "expr" },
  { code: "~h;", cat: "expr" },
  { code: "!f;", cat: "expr" },
  { code: "+p;", cat: "expr" },
  { code: "[];", cat: "expr" },
  { code: "{};", cat: "flow" },
  { code: "30;", cat: "expr" },

  // L = 4
  { code: "n++;", cat: "counter" },
  { code: "++n;", cat: "counter" },
  { code: "h|0;", cat: "hash" },
  { code: "f^n;", cat: "expr" },
  { code: "~~h;", cat: "hash" },
  { code: "[n];", cat: "expr" },
  { code: "[h];", cat: "expr" },

  // L = 5
  { code: "n+=1;", cat: "counter" },
  { code: "h^=f;", cat: "hash" },
  { code: "h^=n;", cat: "hash" },
  { code: "h^=1;", cat: "hash" },
  { code: "h|=1;", cat: "hash" },
  { code: "[+n];", cat: "expr" },
  { code: "0xff;", cat: "expr" },

  // L = 6
  { code: "(n++);", cat: "counter" },
  { code: "(++n);", cat: "counter" },
  { code: "n=n+1;", cat: "counter" },
  { code: "h^=13;", cat: "hash" },
  { code: "h^=31;", cat: "hash" },
  { code: "[n,h];", cat: "expr" },
  { code: "({n});", cat: "expr" },

  // L = 7 (includes live progress bar builders)
  { code: 'b+="#";', cat: "bar_on" },
  { code: 'b+="-";', cat: "bar_off" },
  { code: "h^=f+n;", cat: "hash" },
  { code: "h^=n+1;", cat: "hash" },
  { code: "h^=f|1;", cat: "hash" },
  { code: "n+=1|0;", cat: "counter" },
  { code: "0x1337;", cat: "expr" },

  // L = 8
  { code: "void(n);", cat: "flow" },
  { code: "void(0);", cat: "flow" },
  { code: "h^=h<<5;", cat: "hash" },
  { code: "h^=f<<2;", cat: "hash" },
  { code: "[n,h,f];", cat: "expr" },
  { code: "({f,n});", cat: "expr" },
  { code: "n=(n+1);", cat: "counter" },
  { code: "Math.PI;", cat: "builtin" },

  // L = 9
  { code: "void(+n);", cat: "flow" },
  { code: "h^=h>>>7;", cat: "hash" },
  { code: "h^=h<<13;", cat: "hash" },
  { code: "(h^=f+1);", cat: "hash" },
  { code: "for(;0;);", cat: "flow" },
  { code: "while(0);", cat: "flow" },
  { code: "+Math.PI;", cat: "builtin" },

  // L = 10
  { code: "void(n++);", cat: "counter" },
  { code: "typeof(b);", cat: "flow" },
  { code: "typeof(h);", cat: "flow" },
  { code: "h^=h>>>17;", cat: "hash" },
  { code: "({f,n,h});", cat: "expr" },
  { code: "[n,h,f,p];", cat: "expr" },
  { code: "h=(h^f)|0;", cat: "hash" },
  { code: "if(1)n+=1;", cat: "flow" },

  // L = 11
  { code: "if(f>=0)n;", cat: "expr" }, // 10
  { code: "if(1)(n++);", cat: "flow" },
  { code: "0x811c9dc5;", cat: "hash" },
  { code: "(h^=f,n++);", cat: "counter" },
  { code: "[n,h,f,10];", cat: "expr" },
  { code: "Math.LN2*n;", cat: "builtin" },

  // L = 12
  { code: "if(n>=0)n++;", cat: "flow" },
  { code: "while(0)n++;", cat: "flow" },
  { code: "for(;0;)n++;", cat: "flow" },
  { code: "Math.abs(h);", cat: "builtin" },
  { code: "h=(h^n+1)|0;", cat: "hash" },
  { code: "(()=>n++)();", cat: "flow" },

  // L = 13
  { code: "for(n+=1;0;);", cat: "flow" },
  { code: "if(f>=0)n+=1;", cat: "flow" },
  { code: "Math.sign(n);", cat: "builtin" },
  { code: "h^=0x1000193;", cat: "hash" },
  { code: "h=(h<<5)-h|0;", cat: "hash" },

  // L = 14
  { code: "Math.abs(h^f);", cat: "builtin" },
  { code: "Math.clz32(h);", cat: "builtin" },
  { code: "if(n>=0)(n++);", cat: "flow" },
  { code: "[n].map(x=>x);", cat: "builtin" },
  { code: "(h^=h>>>16)|0;", cat: "hash" },

  // L = 15
  { code: "(()=>{n++;})();", cat: "flow" },
  { code: "(()=>{++n;})();", cat: "flow" },
  { code: "h=((h<<5)-h)|0;", cat: "hash" },
  { code: "Math.imul(h,3);", cat: "builtin" },
  { code: "if(f>=0)(n+=1);", cat: "flow" },
  { code: "do{n;}while(0);", cat: "flow" },

  // L = 16
  { code: "Math.clz32(h^n);", cat: "builtin" },
  { code: "Math.imul(h,31);", cat: "builtin" },
  { code: "do{+n;}while(0);", cat: "flow" },
  { code: "[n,h].map(x=>x);", cat: "builtin" },
  { code: "Math.max(n,f,0);", cat: "builtin" },

  // L = 17
  { code: "do{n++;}while(0);", cat: "flow" },
  { code: "Math.max(n,f,10);", cat: "builtin" },
  { code: "h=((h<<5)-h+n)|0;", cat: "hash" },
  { code: "try{n++;}catch{};", cat: "flow" },
  { code: '"bad_apple"[n&7];', cat: "expr" },

  // L = 18
  { code: "do{n+=1;}while(0);", cat: "flow" },
  { code: "h=Math.imul(h,31);", cat: "hash" },
  { code: '"silhouette"[n&7];', cat: "expr" },
  { code: "for(n++;0;)h^=f+n;", cat: "flow" },
  { code: "[n,h].every(x=>1);", cat: "builtin" },

  // L = 19
  { code: "Number.isFinite(n);", cat: "builtin" },
  { code: "h=Math.imul(h,131);", cat: "hash" },
  { code: "for(n+=1;0;)h^=f+n;", cat: "flow" },
  { code: "if(h&1)n++;else++n;", cat: "flow" },

  // L = 20
  { code: "do{h^=f+n;}while(0);", cat: "flow" },
  { code: "Number.isInteger(n);", cat: "builtin" },
  { code: "h=Math.imul(h^f,31);", cat: "hash" },
  { code: "[n,h,f].map(x=>x^1);", cat: "builtin" },

  // L = 21
  { code: "try{n+=1;}catch(e){};", cat: "flow" },
  { code: "h=Math.imul(h^n,131);", cat: "hash" },
  { code: "(()=>{h^=f;n+=1;})();", cat: "flow" },
  { code: "Array.isArray([n,h]);", cat: "builtin" },
  { code: "Object.keys({f,n,h});", cat: "builtin" },

  // L = 22
  { code: "if(h&1)n++;else(h^=f);", cat: "flow" },
  { code: "(()=>{h^=f+n;n++;})();", cat: "flow" },
  { code: "try{h^=f;n++;}catch{};", cat: "flow" },

  // L = 23
  { code: "if(h&1)(n++);else(++n);", cat: "flow" },
  { code: "Object.freeze({f,n,h});", cat: "builtin" },
  { code: "Array.isArray([n,h,f]);", cat: "builtin" },
  { code: "(h^=f,n+=1,h=(h<<3)^n);", cat: "hash" },

  // L = 24
  { code: "h=Math.imul(h,16777619);", cat: "hash" },
  { code: "Number.isSafeInteger(n);", cat: "builtin" },
  { code: "String.fromCharCode(65);", cat: "builtin" },
  { code: "try{h^=f+n;n++;}catch{};", cat: "flow" },
  { code: "[n,h,f].filter(x=>x>=0);", cat: "builtin" },

  // L = 25
  { code: "[n,h].reduce((a,c)=>a^c);", cat: "builtin" },
  { code: "if(h&1)(h^=f);else(n+=1);", cat: "flow" },
  { code: "h=(Math.imul(h,131)+n)|0;", cat: "hash" },

  // L = 26
  { code: "h=Math.imul(h^n,16777619);", cat: "hash" },
  { code: "switch(h&1){default:n++;};", cat: "flow" },
  { code: "(()=>{h=(h^f)|0;n+=1;})();", cat: "flow" },
  { code: "Object.entries({f,n,h,p});", cat: "builtin" },

  // L = 27
  { code: "do{h=(h^f)|0;n++;}while(0);", cat: "flow" },
  { code: "if(h&1)(h^=f+n);else(n+=1);", cat: "flow" },
  { code: "[n,h,f].reduce((a,c)=>a^c);", cat: "builtin" },

  // L = 28
  { code: "try{h^=f+1;n+=1;}catch(e){};", cat: "flow" },
  { code: "h=Math.imul(h^f,16777619)|0;", cat: "hash" },
  { code: "String.fromCharCode(65|n&7);", cat: "builtin" },

  // L = 29
  { code: "String.fromCharCode(65+n%26);", cat: "builtin" },
  { code: "[n,h,f,p].reduce((a,c)=>a+c);", cat: "builtin" },
  { code: "if((h&3)===0)(n++);else(++n);", cat: "flow" },

  // L = 30
  { code: "h=(Math.imul(h^n,16777619))|0;", cat: "hash" },
  { code: "(()=>{h^=h<<13;n=(n+1)|0;})();", cat: "flow" },

  // L = 31
  { code: "try{h=Math.imul(h,31);}catch{};", cat: "flow" },
  { code: "[n,h,f].reduce((a,c)=>a^c,h|0);", cat: "builtin" },

  // L = 32
  { code: "do{h^=h<<13;h^=h>>>17;}while(0);", cat: "hash" },
  { code: "h=Math.imul(h^(f&255),16777619);", cat: "hash" },
  { code: "Object.getOwnPropertyNames({n});", cat: "builtin" },

  // L = 33
  { code: "(()=>{h^=h>>>17;h^=h<<5;n++;})();", cat: "hash" },
  { code: "if(h&1)(h^=0x9e3779b9);else(n++);", cat: "flow" },

  // L = 34
  { code: "(()=>{h=(h+0x9e3779b9)|0;n++;})();", cat: "hash" },
  { code: "if(n>=0)(h=(h^f)|0);else(h=(h^1));", cat: "flow" },

  // L = 35
  { code: "do{h=Math.imul(h,31);n++;}while(0);", cat: "flow" },
  { code: "switch(h&3){case(0):n++;default:;};", cat: "flow" },

  // L = 36
  { code: "h=(Math.imul(h^(f+n),16777619))>>>0;", cat: "hash" },
  { code: "(()=>{h=Math.imul(h,31)|0;n+=1;})();", cat: "flow" },

  // L = 37
  { code: "try{h=Math.imul(h^n,31);n++;}catch{};", cat: "flow" },
  { code: "[n,h,f,p].filter(x=>(x^h)>=0).length;", cat: "builtin" },

  // L = 38
  { code: "(()=>{h=Math.imul(h^f,131)|0;n++;})();", cat: "flow" },
  { code: "if((h&1)===0){h^=f+n;n++;}else{h^=n;};", cat: "flow" },

  // L = 39
  { code: "try{h=(h^0x811c9dc5)|0;n++;}catch(e){};", cat: "flow" },
  { code: "(()=>{h=Math.imul(h^n,16777619)|0;})();", cat: "hash" },

  // L = 40
  { code: "try{h=(h^0x811c9dc5)|0;n+=1;}catch(e){};", cat: "flow" },
  { code: "do{h=(h+0x7ed55d16)+(h<<12)|0;}while(0);", cat: "hash" }
];

export const MAX_TOKEN_LEN = 40;

/** @type {Array<Array<{ code: string, cat: string, len: number, colors: Uint8Array }>>} */
export const TOKENS_BY_LEN = Array.from({ length: MAX_TOKEN_LEN + 1 }, () => []);

export let BAR_ON_TOKEN = null;
export let BAR_OFF_TOKEN = null;

function initAndVerifyTokenBank() {
  for (const raw of RAW_STATEMENTS) {
    const { code, cat } = raw;
    const len = code.length;

    if (len < 1 || len > MAX_TOKEN_LEN) {
      throw new Error(`Token length out of bounds (${len}): ${code}`);
    }
    if (!code.endsWith(";")) {
      throw new Error(`Token must be semicolon-terminated: ${code}`);
    }
    if (code.includes("//") || code.includes("/*")) {
      throw new Error(`Token must never contain comment sequences: ${code}`);
    }
    for (let i = 0; i < len; i++) {
      const cc = code.charCodeAt(i);
      if (cc < 0x21 || cc > 0x7e) {
        throw new Error(
          `Token contains illegal whitespace or non-ASCII char 0x${cc.toString(16)} at ${i}: ${code}`
        );
      }
    }

    // Genuine runtime execution check on every single statement in the bank
    let res;
    try {
      const fn = new Function("n", "h", "b", "f", "p", `${code}\nreturn {n,h,b};`);
      res = fn(3, 2166136261, "#", 42, 12);
    } catch (err) {
      throw new Error(`Token failed execution self-test (${code}): ${err.message}`);
    }
    if (
      !res ||
      !Number.isInteger(res.n) ||
      !Number.isFinite(res.h) ||
      typeof res.b !== "string"
    ) {
      throw new Error(`Token corrupted VM state types (${code}): ${JSON.stringify(res)}`);
    }

    const entry = {
      code,
      cat,
      len,
      colors: tokenizeSyntaxColors(code)
    };

    if (cat === "bar_on") {
      BAR_ON_TOKEN = entry;
    } else if (cat === "bar_off") {
      BAR_OFF_TOKEN = entry;
    } else {
      TOKENS_BY_LEN[len].push(entry);
    }
  }

  if (!BAR_ON_TOKEN || !BAR_OFF_TOKEN) {
    throw new Error("Missing progress bar builder tokens (bar_on / bar_off).");
  }

  for (let len = 1; len <= MAX_TOKEN_LEN; len++) {
    if (TOKENS_BY_LEN[len].length === 0) {
      throw new Error(`Token bank missing exact-length coverage for L=${len}`);
    }
  }
}

initAndVerifyTokenBank();
