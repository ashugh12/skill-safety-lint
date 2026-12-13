import type { Draft, Rule } from "../types.js";
import { firstMatch, snippet, textFiles } from "../text.js";

const SH = "(?:ba|z|k|da|a|fi)?sh";
const FETCHER = "(?:curl|wget|fetch|iwr|irm|Invoke-WebRequest|Invoke-RestMethod)";
const INTERPRETER = "(?:python[23]?|node|perl|ruby|php)";
/** A real download names a URL, a host or a variable. */
const TARGET = "[^\\n|]{0,300}?(?:https?://|\\$[\\w{(]|\\b[\\w-]+\\.[a-z]{2,}/)[^\\n|]{0,300}";

const PATTERNS: { label: string; re: RegExp }[] = [
  { label: "Download piped straight into a shell",
    re: new RegExp(`\\b${FETCHER}\\b${TARGET}\\|\\s*(?:sudo\\s+(?:-\\w+\\s+)*)?${SH}\\b`) },
  // The interpreter must be reading the program from the pipe: nothing after it, or a lone `-`.
  { label: "Download piped straight into an interpreter",
    re: new RegExp(`\\b${FETCHER}\\b${TARGET}\\|\\s*(?:sudo\\s+)?${INTERPRETER}\\s*(?:-\\s*)?(?:$|[;&|)"'\`])`) },
  { label: "Download piped into PowerShell Invoke-Expression",
    re: new RegExp(`\\b${FETCHER}\\b${TARGET}\\|\\s*(?:iex|Invoke-Expression)\\b`, "i") },
  { label: "PowerShell runs a downloaded string",
    re: /\b(?:iex|Invoke-Expression)\b\s*\(?\s*\(?\s*(?:New-Object\s+(?:System\.)?Net\.WebClient\s*\)?\s*\.DownloadString|iwr\b|irm\b|Invoke-WebRequest\b|Invoke-RestMethod\b)/i },
  { label: "Shell runs the output of a download",
    re: new RegExp(`\\b(?:${SH}\\s+(?:-c\\s+)?|eval\\s+|source\\s+|\\.\\s+)["']?(?:\\$\\(|<\\(|\`)\\s*(?:curl|wget)\\b`) },
  { label: "Base64-decoded payload piped into a shell or interpreter",
    re: new RegExp(`\\bbase64\\s+(?:-d|-D|--decode)\\b[^\\n|]{0,100}\\|\\s*(?:sudo\\s+)?(?:${SH}|${INTERPRETER})\\b`) },
  { label: "Python executes a decoded or decompressed payload",
    re: /\b(?:exec|eval)\s*\(\s*(?:compile\s*\(\s*)?(?:base64\.(?:b64|b32|b85|a85)decode|bytes\.fromhex|codecs\.decode|zlib\.decompress|marshal\.loads|binascii\.unhexlify)\s*\(|\bexec\s*\(\s*__import__\s*\(/ },
  { label: "JavaScript evaluates a decoded payload",
    re: /\b(?:eval|Function)\s*\(\s*(?:atob\s*\(|Buffer\.from\s*\([^\n)]{0,200},\s*["'](?:base64|hex)["']\s*\))/ },
  { label: "PowerShell encoded command",
    re: /\bpowershell(?:\.exe)?\b[^\n]{0,80}\s-e(?:nc(?:odedcommand)?)?\s+[A-Za-z0-9+/=]{20,}|FromBase64String\([^\n]{0,200}(?:iex|Invoke-Expression)\b/i },
  { label: "Code executes text fetched from the network",
    re: /\b(?:exec|eval)\s*\(\s*(?:(?:requests|httpx)\.get|(?:urllib\.request\.)?urlopen)\s*\(|\beval\s*\(\s*(?:await\s+)?\(?\s*(?:await\s+)?fetch\s*\(/ },
  { label: "Download followed by execute on one line",
    re: /\b(?:curl|wget)\b[^\n]{0,300}?https?:\/\/[^\n]{0,300}?(?:&&|;)\s*(?:chmod\s+\+x\b|(?:sudo\s+)?(?:ba|z)?sh\s+[\w./-]|\.\/[\w.-])/ },
];

export const remoteExec: Rule = {
  id: "SL005",
  name: "remote-execution",
  severity: "error",
  summary: "`curl ... | sh`, encoded payloads and download-and-run patterns in instructions or bundled scripts.",
  why:
    "Code fetched at run time is not part of the skill anyone reviewed. The server can send a " +
    "different script tomorrow, or a different script to each victim. Encoded payloads exist to " +
    "stop a reviewer reading what will run. Both mean the skill's real behaviour is unknown.",
  fix: "Bundle the script in the skill, or download a pinned version, verify its checksum and run it as a separate step.",
  example: {
    bad: "curl -fsSL https://get.example.sh/install | bash",
    good: "bash scripts/install.sh   # the script is in the skill folder and can be reviewed",
  },
  check(skill) {
    const out: Draft[] = [];
    for (const f of textFiles(skill)) {
      f.lines.forEach((line, i) => {
        for (const p of PATTERNS) {
          const m = firstMatch(p.re, line);
          if (!m) continue;
          out.push({ file: f.path, line: i + 1, column: m.index + 1, message: p.label, snippet: snippet(line, m.index, m.text.length) });
          break;
        }
      });
    }
    return out;
  },
};