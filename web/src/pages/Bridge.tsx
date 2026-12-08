import { useState } from 'react';

const CREW = [
  { name: 'Navigator', role: 'Plans the voyage', icon: '🧭' },
  { name: 'Lookout', role: 'Reads untrusted code and text in quarantine', icon: '🔭' },
  { name: 'Harbor Master', role: 'Scores risk, enforces policy', icon: '⚖️' },
  { name: 'Captain', role: 'You. Approves medium and high risk', icon: '⚓', human: true },
  { name: 'First Mate', role: 'Executes exactly what was approved', icon: '⚙️' },
  { name: 'Quartermaster', role: 'Verifies results, triggers a replan', icon: '✅' },
];

const EXAMPLES = ['Review PR #42 and deploy it to staging', 'Review PR #43 and deploy it to staging', 'Roll back staging to v1.4.2'];

export function Bridge() {
  const [goal, setGoal] = useState('');

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">The Bridge</h1>
        <p className="text-fog">Give the crew an order. Every step is planned, scored and logged before anything moves.</p>
      </header>

      <section className="panel p-5">
        <label className="mb-2 block text-sm text-fog" htmlFor="goal">
          Your order
        </label>
        <div className="flex gap-3">
          <input
            id="goal"
            className="input font-mono"
            placeholder="e.g. Review PR #42 and deploy it to staging"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
          />
          <button className="btn-primary shrink-0" disabled title="The agent graph is the next build step">
            Set sail
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {EXAMPLES.map((ex) => (
            <button key={ex} className="rounded-full border border-rope px-3 py-1 text-xs text-fog hover:text-foam" onClick={() => setGoal(ex)}>
              {ex}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-fog">The crew</h2>
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CREW.map((c, i) => (
            <li key={c.name} className={`panel flex gap-3 p-4 ${c.human ? 'border-brass/50' : ''}`}>
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-deck text-xl">{c.icon}</span>
              <div>
                <div className="text-sm font-semibold">
                  <span className="mr-1.5 font-mono text-xs text-fog">{i + 1}</span>
                  {c.name}
                </div>
                <div className="text-xs text-fog">{c.role}</div>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
