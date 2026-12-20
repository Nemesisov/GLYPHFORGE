import { strings } from './i18n';

export function App() {
  return (
    <main className="app">
      <h1>{strings.app.name}</h1>
      <p>{strings.app.tagline}</p>
    </main>
  );
}
