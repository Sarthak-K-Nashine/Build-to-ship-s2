export type Risk = 'low' | 'medium' | 'high';

const STYLE: Record<Risk, string> = {
  low: 'bg-safe/10 text-safe ring-safe/30',
  medium: 'bg-swell/10 text-swell ring-swell/30',
  high: 'bg-pirate/10 text-pirate ring-pirate/40',
};

const LABEL: Record<Risk, string> = { low: 'Low', medium: 'Medium', high: 'High' };

export function RiskBadge({ risk, tainted }: { risk: Risk; tainted?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ${STYLE[risk]}`}>{LABEL[risk]} risk</span>
      {tainted && (
        <span
          className="rounded-md bg-pirate/15 px-2 py-0.5 text-xs font-semibold text-pirate ring-1 ring-pirate/40"
          title="Arguments came from untrusted content"
        >
          ☠ Tainted
        </span>
      )}
    </span>
  );
}
