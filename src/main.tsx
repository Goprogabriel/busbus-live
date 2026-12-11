import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import PublicForm from './PublicForm';
import './style.css';
import './public-form.css';

const Admin = lazy(() => import('./admin/Admin'));
const Demo = lazy(() => import('./Demo'));

function App() {
  const [route, setRoute] = useState(location.hash);
  useEffect(() => {
    const listen = () => setRoute(location.hash);
    window.addEventListener('hashchange', listen);
    return () => window.removeEventListener('hashchange', listen);
  }, []);
  return <Suspense fallback={<main className="center-state" role="status">Indlæser…</main>}>
    {/^#\/admin(?:[/?]|$)/.test(route) ? <Admin route={route} /> : route === '#/demo' ? <Demo /> : <PublicForm />}
  </Suspense>;
}

createRoot(document.getElementById('root')!).render(<App />);
