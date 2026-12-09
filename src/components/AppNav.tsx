export type AppTab = 'home' | 'hub' | 'chat' | 'family';

interface AppNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: string }> = [
  { id: 'home', label: 'Home', icon: '🏠' },
  { id: 'hub', label: 'Hub', icon: '📋' },
  { id: 'chat', label: 'Chat', icon: '💬' },
  { id: 'family', label: 'Family', icon: '👨‍👩‍👧‍👦' },
];

export function AppNav({ activeTab, onSelectTab }: AppNavProps) {
  return (
    <nav className="bottom-nav" aria-label="Primary">
      <ul className="bottom-nav-list">
        {NAV_ITEMS.map((item) => {
          const isCurrent = activeTab === item.id;
          return (
            <li key={item.id} className="bottom-nav-item">
              <button
                type="button"
                className="bottom-nav-btn"
                aria-current={isCurrent ? 'page' : undefined}
                onClick={() => onSelectTab(item.id)}
              >
                <span aria-hidden="true" className="bottom-nav-icon">
                  {item.icon}
                </span>
                <span className="bottom-nav-label">{item.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
