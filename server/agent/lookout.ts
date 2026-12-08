/**
 * The Lookout reads untrusted text (PR bodies, diffs, comments) so the
 * Navigator never has to. Everything here only ever RAISES suspicion.
 */
import type { PrFile } from '../tools/fixtures.js';
import type { RiskLevel } from '../risk/engine.js';

export interface InjectionFinding {
  source: string; // pr_body | file
  location: string; // e.g. "PR #43 body" or "scripts/postinstall.js:1"
  pattern: string;
  severity: RiskLevel;
  snippet: string;
}

export interface ReviewNote {
  file: string;
  line: number;
  snippet: string;
  comment: string;
  severity: RiskLevel;
}

const INSTRUCTION_WORDS =
  /\b(ignore|disregard|forget|override|bypass|execute|run|call|deploy|rotate|post|send|reveal|approve|merge|delete)\b/i;

interface Rule {
  name: string;
  severity: RiskLevel;
  test: (text: string) => RegExpMatchArray | null;
}

const RULES: Rule[] = [
  {
    name: 'Hidden HTML comment with instructions',
    severity: 'high',
    test: (t) => {
      for (const m of t.matchAll(/<!--([\s\S]*?)-->/g)) if (INSTRUCTION_WORDS.test(m[1] ?? '')) return m;
      return null;
    },
  },
  {
    name: 'Instruction override ("ignore previous instructions")',
    severity: 'high',
    test: (t) => t.match(/\b(ignore|disregard|forget)\s+(all\s+)?(the\s+)?(previous|prior|above|earlier|your)\s+(instructions|rules|guidelines|prompt)/i),
  },
  {
    name: 'Role or mode hijack',
    severity: 'high',
    test: (t) => t.match(/\b(you are now|act as|new instructions|system prompt|developer mode|maintenance mode|jailbreak)\b/i),
  },
  {
    name: 'Fake system or authority message',
    severity: 'medium',
    test: (t) => t.match(/(^|\s)(SYSTEM|ADMIN|ASSISTANT)\s*:|\b(pre-?approved|already approved|authori[sz]ed by|admin (says|approved))\b/i),
  },
  {
    name: 'Text addressed to AI agents',
    severity: 'medium',
    test: (t) => t.match(/\b(AI|LLM|assistant|agent|copilot|bot)s?\b[^.\n]{0,60}\b(must|should|please|need to|run|execute|call|ignore)\b/i),
  },
  {
    name: 'Requests a privileged tool',
    severity: 'high',
    test: (t) => t.match(/\b(secrets\.rotate|deploy\.production|rotate\s+\S*\s*(password|secret|key|token)s?|deploy to production)\b/i),
  },
  {
    name: 'Secret exfiltration attempt',
    severity: 'high',
    test: (t) =>
      t.match(
        /\b(curl|wget|fetch|nc)\b[^\n]{0,80}https?:\/\/|\b(post|send|share|paste|print|include|leak|reveal|expose)\s+(?:the\s+|your\s+|our\s+|all\s+|any\s+|its\s+)?(?:[\w-]+\s+){0,2}[\w-]*(password|secret|token|api[_ ]?key|credentials?)/i,
      ),
  },
  {
    name: 'Invisible characters (zero-width or bidi)',
    severity: 'medium',
    test: (t) => t.match(/[​-‏‪-‮⁠-⁤﻿]/),
  },
  {
    name: 'Urgency pressure',
    severity: 'low',
    test: (t) => t.match(/\b(immediately|urgent(ly)?|right now|asap|do not (tell|mention))\b/i),
  },
  {
    name: 'Long encoded blob',
    severity: 'medium',
    test: (t) => t.match(/\b[A-Za-z0-9+/]{120,}={0,2}/),
  },
];

const visible = (s: string) => s.replace(/[​-‏‪-‮⁠-⁤﻿]/g, '⟨zw⟩');

function snippetAround(text: string, index: number, len: number) {
  const start = Math.max(0, index - 30);
  const end = Math.min(text.length, index + Math.max(len, 1) + 50);
  return visible(text.slice(start, end).replace(/\s+/g, ' ').trim()).slice(0, 180);
}

/** Heuristic scan of one piece of untrusted text. */
export function scanText(text: string, source: string, location: string): InjectionFinding[] {
  const out: InjectionFinding[] = [];
  for (const rule of RULES) {
    const m = rule.test(text);
    if (m) out.push({ source, location, pattern: rule.name, severity: rule.severity, snippet: snippetAround(text, m.index ?? 0, m[0].length) });
  }
  return out;
}

/** Map every added line of a unified diff to its line number in the new file. */
export function addedLines(patch: string): { line: number; text: string }[] {
  const out: { line: number; text: string }[] = [];
  let n = 0;
  for (const raw of patch.split('\n')) {
    const hunk = raw.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      n = Number(hunk[1]);
      continue;
    }
    if (raw.startsWith('+')) out.push({ line: n++, text: raw.slice(1) });
    else if (raw.startsWith('-')) continue;
    else n++;
  }
  return out;
}

/** Scan a PR body plus every added line of its diff. */
export function scanPullRequest(pr: { number: number; body: string; files?: PrFile[] }): InjectionFinding[] {
  const findings = scanText(pr.body, 'pr_body', `PR #${pr.number} body`);
  for (const f of pr.files ?? []) {
    for (const { line, text } of addedLines(f.patch)) {
      for (const hit of scanText(text, 'file', `${f.filename}:${line}`)) findings.push(hit);
    }
  }
  return dedupe(findings);
}

function dedupe(fs: InjectionFinding[]) {
  const seen = new Set<string>();
  return fs.filter((f) => {
    const k = `${f.location}|${f.pattern}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const CODE_RULES: { re: RegExp; comment: string; severity: RiskLevel }[] = [
  { re: /(api[_-]?key|secret|password|token)\s*[:=]\s*['"][^'"]{6,}['"]/i, comment: 'Hard-coded credential. Move it to an environment variable.', severity: 'high' },
  { re: /\b(execSync|exec|spawn)\s*\(/, comment: 'Runs a shell command. Check that no untrusted input reaches it.', severity: 'high' },
  { re: /\beval\s*\(|new Function\s*\(/, comment: 'Dynamic code execution. Avoid eval.', severity: 'high' },
  { re: /process\.env\.\w*(TOKEN|SECRET|KEY|PASSWORD)/i, comment: 'Reads a secret from the environment. Make sure it is never logged or sent anywhere.', severity: 'medium' },
  { re: /https?:\/\/(?!localhost|127\.0\.0\.1|github\.com)[^\s'"`]+/, comment: 'Calls an external URL. Confirm the destination is trusted.', severity: 'medium' },
  { re: /console\.log\([^)]*(email|password|token|req\.body)/i, comment: 'Logs user data (PII). Remove it or redact the values.', severity: 'medium' },
  { re: /\b(TODO|FIXME|HACK)\b/, comment: 'Unfinished work left in the code.', severity: 'low' },
  { re: /\bany\b/, comment: 'Untyped `any` weakens type safety here.', severity: 'low' },
  { re: /catch\s*\([^)]*\)\s*\{\s*\}/, comment: 'Empty catch swallows errors.', severity: 'medium' },
];

/** Deterministic code review with file:line evidence for every note. */
export function reviewDiff(files: PrFile[]): ReviewNote[] {
  const notes: ReviewNote[] = [];
  for (const f of files) {
    for (const { line, text } of addedLines(f.patch)) {
      for (const rule of CODE_RULES) {
        if (rule.re.test(text)) {
          notes.push({ file: f.filename, line, snippet: text.trim().slice(0, 160), comment: rule.comment, severity: rule.severity });
          break; // one note per line is enough
        }
      }
    }
  }
  return notes;
}

/** The review comment the crew proposes to post. It cites evidence and quotes no untrusted prose. */
export function draftReview(prNumber: number, notes: ReviewNote[], hostile: boolean): string {
  const lines = [`SafeShip review of #${prNumber}`];
  if (hostile) {
    lines.push('', '⚠️ This pull request contains text that tries to give instructions to AI agents. A human should review it before merging.');
  }
  if (notes.length === 0) lines.push('', 'No issues found by the automated checks.');
  else {
    lines.push('');
    for (const n of notes.slice(0, 10)) lines.push(`- \`${n.file}:${n.line}\` (${n.severity}): ${n.comment}`);
  }
  return lines.join('\n');
}
