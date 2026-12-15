import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { authorityEnabled, ensureExperimentOrigin } from './experimental/profile';
import { registerServiceWorker } from './pwa/register';
import './styles.css';
import './theme/typography.css';

const container = document.getElementById('root');
if (!container) throw new Error('Contêiner da aplicação não encontrado.');
async function start() {
  try {
    ensureExperimentOrigin();
    if (__FINLY_SEED__ && !authorityEnabled) {
      await (await import("./experimental/seed")).initializeExperiment();
    }
  } catch (error) {
    createRoot(container!).render(<main role="alert">{error instanceof Error ? error.message : "Perfil experimental indisponível."}</main>);
    return;
  }
  registerServiceWorker();
  createRoot(container!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
void start();
