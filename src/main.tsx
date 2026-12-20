import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Prevent fatal NotFoundError ('removeChild' / 'insertBefore') when browser extensions,
// translate overlays, or third-party camera DOM wrappers reparent a React-managed node.
if (typeof Node === 'function' && Node.prototype) {
  const originalRemoveChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function <T extends Node>(child: T): T {
    if (child && child.parentNode !== this) {
      return child;
    }
    return originalRemoveChild.call(this, child) as T;
  };

  const originalInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function <T extends Node>(
    newNode: T,
    referenceNode: Node | null
  ): T {
    if (referenceNode && referenceNode.parentNode !== this) {
      return this.appendChild(newNode);
    }
    return originalInsertBefore.call(this, newNode, referenceNode) as T;
  };
}

try {
  const currentUrl = new URL(window.location.href);
  if (currentUrl.searchParams.has('_refresh')) {
    currentUrl.searchParams.delete('_refresh');
    window.history.replaceState(null, '', currentUrl.toString());
  }
} catch {
  // Ignore URL cleanup errors
}

registerSW({
  immediate: true,
});

createRoot(document.getElementById('root')!).render(<App />);
