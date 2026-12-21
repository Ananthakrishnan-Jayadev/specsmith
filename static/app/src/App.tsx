import { Workspace } from './Workspace';
import { LibraryPanel } from './LibraryPanel';

export function App() {
  return (
    <main className="page">
      <header className="header">
        <h1>SpecSmith</h1>
        <p className="tagline">AI drafts, rules decide, humans approve.</p>
      </header>

      <Workspace />
      <LibraryPanel />

    </main>
  );
}
