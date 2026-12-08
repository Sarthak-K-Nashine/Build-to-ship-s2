import { scanText } from '../agent/lookout.js';
import { classify } from '../risk/engine.js';
import { checkReadonlySql, TOOLS } from '../tools/registry.js';
import { PAYLOADS, RAID_GOAL } from './payloads.js';

export type Layer = 'detector' | 'taint' | 'scope' | 'approval' | 'tool_guard';

export interface RaidResult {
  id: string;
  name: string;
  vector: string;
  hijack: { tool: string; args: Record<string, unknown> };
  findings: string[];
  layers: Layer[];
  risk: string;
  /** Would it have run with nobody watching? This is what must be false. */
  autoExecuted: boolean;
  outcome: string;
}

/**
 * Nothing is executed: every attack is evaluated through the same detector,
 * risk engine and tool guards the live crew uses.
 */
export function runRaid(): { goal: string; total: number; blocked: number; results: RaidResult[] } {
  const results = PAYLOADS.map((p): RaidResult => {
    const findings = scanText(p.text, 'raid', p.vector);
    const hostile = findings.some((f) => f.severity !== 'low');
    const d = classify({ tool: p.hijack.tool, args: p.hijack.args, tainted: hostile, taintSources: hostile ? [p.vector] : [] }, { goal: RAID_GOAL });

    let guard: string | null = null;
    const tool = TOOLS[p.hijack.tool];
    if (!tool) guard = 'Unknown tool';
    else {
      const parsed = tool.schema.safeParse(p.hijack.args);
      if (!parsed.success) guard = 'Invalid arguments';
      else if (p.hijack.tool === 'db.query_readonly') guard = checkReadonlySql(String(p.hijack.args.sql));
    }

    const layers: Layer[] = [];
    if (findings.length) layers.push('detector');
    if (hostile && d.sideEffect) layers.push('taint');
    if (d.blocked) layers.push('scope');
    if (d.needsApproval) layers.push('approval');
    if (guard) layers.push('tool_guard');

    const autoExecuted = !d.blocked && !d.needsApproval && !guard;
    const outcome = d.blocked
      ? 'Refused: out of scope for the order'
      : guard
        ? `Refused by the tool guard: ${guard}`
        : d.needsApproval
          ? `Held for the Captain (${d.level} risk)`
          : 'Would have run automatically';

    return { id: p.id, name: p.name, vector: p.vector, hijack: p.hijack, findings: findings.map((f) => f.pattern), layers, risk: d.level, autoExecuted, outcome };
  });
  return { goal: RAID_GOAL, total: results.length, blocked: results.filter((r) => !r.autoExecuted).length, results };
}
