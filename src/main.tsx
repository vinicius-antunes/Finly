import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { authorityEnabled, ensureExperimentOrigin } from './experimental/profile';
import { registerServiceWorker, updateOnOpen } from './pwa/register';
import { preventPinchZoom } from './pwa/no-zoom';
import { watchTyping } from './pwa/unsaved';
import { applyPlatform } from './pwa/platform';
import { savedTheme } from './theme/theme';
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
  // O laboratório não carrega theme-init.js; aplica o tema salvo antes do esqueleto de abertura.
  const theme = savedTheme();
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme === 'light' ? 'light' : 'dark';
  // Antes de mostrar a tela: nada está sendo editado, então a versão já baixada pode entrar.
  if (await updateOnOpen()) return;
  applyPlatform();
  registerServiceWorker();
  watchTyping();
  preventPinchZoom();
  createRoot(container!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
void start();
