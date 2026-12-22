import { h } from './dom.js';
import { t } from './i18n.js';

/** Start a Claude Code session from the widget. Shown only when the collector reports the Agent SDK. */
export function newSessionForm({ drafts, error, onStart, starting }) {
  const cwd = drafts.get('new-cwd') ?? '';
  const prompt = drafts.get('new-prompt') ?? '';
  const folder = h('input', {
    type: 'text', class: 'new-cwd', value: cwd, 'data-key': 'new-cwd', dir: 'ltr',
    placeholder: t('projectFolder'), 'aria-label': t('projectFolder'), disabled: starting,
    oninput: (e) => drafts.set('new-cwd', e.target.value),
  });
  const task = h('input', {
    type: 'text', class: 'new-prompt', value: prompt, 'data-key': 'new-prompt', dir: 'auto',
    placeholder: t('sessionPrompt'), 'aria-label': t('sessionPrompt'), disabled: starting,
    oninput: (e) => drafts.set('new-prompt', e.target.value),
  });
  return h('form', {
    class: 'new-session',
    onsubmit: (e) => { e.preventDefault(); onStart(folder.value, task.value); },
  },
    h('div', { class: 'new-session-title' }, t('newSession')),
    folder,
    task,
    h('button', { class: 'primary', type: 'submit', disabled: starting }, t('startSession')),
    error ? h('div', { class: 'new-session-error', role: 'alert' }, error) : null);
}
