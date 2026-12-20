import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { view } from '@forge/bridge';
import { App } from './App';
import { StatusView } from './StatusView';
import './styles.css';

/** Modules that share this bundle but show the compact F16 status card. */
const STATUS_MODULES = new Set(['specsmith-status-macro', 'specsmith-issue-panel']);

const root = document.getElementById('root');
if (!root) throw new Error('SpecSmith: #root element missing');
const mount = (status: boolean) =>
  createRoot(root).render(<StrictMode>{status ? <StatusView /> : <App />}</StrictMode>);
view.getContext().then(
  (ctx) => mount(STATUS_MODULES.has(ctx.moduleKey)),
  () => mount(false),
);
