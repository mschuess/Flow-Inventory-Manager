import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

const rootElement = document.getElementById('root');

if (rootElement && !rootElement.hasAttribute('data-reactroot-initialized')) {
  rootElement.setAttribute('data-reactroot-initialized', 'true');
  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
} else if (!rootElement) {
  console.error('Flow Inventory could not find its root element.');
}
