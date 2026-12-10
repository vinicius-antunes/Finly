import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { authorityEnabled } from './experimental/profile';
import './styles.css';
import './theme/typography.css';

const container = document.getElementById('root');
if (!container) throw new Error('Contêiner da aplicação não encontrado.');
async function start() {
  if (import.meta.env.MODE === "experimental" && !authorityEnabled) {
    try {
      await (await import("./experimental/seed")).initializeExperiment();
    } catch (error) {
      createRoot(container!).render(<main role="alert">{error instanceof Error ? error.message : "Perfil experimental indisponível."}</main>);
      return;
    }
  }
  createRoot(container!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
void start();
