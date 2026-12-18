import { onChange, renderScene, resetDemo } from './board.js';

function renderAll() {
  renderScene('approvals', document.getElementById('approvals'));
  renderScene('live', document.getElementById('live'));
  renderScene('detail', document.getElementById('detail'));
  renderScene('daily', document.getElementById('daily'));
}

onChange(renderAll);
document.getElementById('reset').onclick = () => { resetDemo(); renderAll(); };
renderAll();
setInterval(() => renderScene('approvals', document.getElementById('approvals')), 1000);
