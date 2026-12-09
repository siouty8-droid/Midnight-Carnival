import './ui/styles.css';
import { MidnightCarnivalApp } from './core/gameApp';

const canvas = document.getElementById('render-canvas') as HTMLCanvasElement | null;
const uiRoot = document.getElementById('ui-root');

if (!canvas || !uiRoot) {
  throw new Error('Midnight Carnival: #render-canvas ou #ui-root introuvable.');
}

new MidnightCarnivalApp(canvas, uiRoot);
