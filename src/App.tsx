import { LeftPanel } from './ui/panels/LeftPanel';
import { RightPanel } from './ui/panels/RightPanel';
import { Stage } from './ui/panels/Stage';
import { TopBar } from './ui/panels/TopBar';
import { useShortcuts } from './ui/use-shortcuts';

export function App() {
  useShortcuts();
  return (
    <div className="app">
      <TopBar />
      <div className="workspace">
        <LeftPanel />
        <Stage />
        <RightPanel />
      </div>
    </div>
  );
}
