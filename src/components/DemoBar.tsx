import { DEMO_PERSONAS } from '../lib/demoStore';

interface DemoBarProps {
  activeUid: string;
  onSelectPersona: (uid: string) => void;
  onResetSeeded: () => void;
  onSimulateUpdate: () => void;
  onExitDemo: () => void;
}

export function DemoBar({
  activeUid,
  onSelectPersona,
  onResetSeeded,
  onSimulateUpdate,
  onExitDemo,
}: DemoBarProps) {
  return (
    <aside className="demo-bar" aria-label="Interactive demo controls">
      <div className="demo-bar-row">
        <span className="pill pill-demo">
          <span aria-hidden="true">🧪</span> Interactive 4-Device Demo
        </span>

        <div className="demo-switcher">
          <label htmlFor="demo-persona-select">Viewing as:</label>
          <select
            id="demo-persona-select"
            value={activeUid}
            onChange={(e) => onSelectPersona(e.target.value)}
          >
            {DEMO_PERSONAS.map((persona) => (
              <option key={persona.uid} value={persona.uid}>
                {persona.displayName} ({persona.deviceLabel})
              </option>
            ))}
          </select>
        </div>

        <div className="demo-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={onSimulateUpdate}>
            Simulate v0.1.1 Update
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onResetSeeded}>
            Reset 4 Devices
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onExitDemo}>
            Exit Demo
          </button>
        </div>
      </div>
    </aside>
  );
}
