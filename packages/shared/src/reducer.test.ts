import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyLiveness, cleanStoredTitle, EMPTY_STATE, hideSession, reduce, STALE_AFTER_MS } from './index';
import type { Envelope, TowerState } from './index';

const SID = 'sess-1';
let clock = 1_000;

function ev(payload: Record<string, unknown>, extra: Partial<Envelope> = {}): Envelope {
  clock += 1;
  return { at: clock, payload: { session_id: SID, cwd: '/Users/me/proj', hook_event_name: 'X', ...payload } as Envelope['payload'], ...extra };
}

function run(...events: Envelope[]): TowerState {
  return events.reduce(reduce, EMPTY_STATE);
}

const session = (s: TowerState, id = SID) => {
  const found = s.sessions[id];
  assert.ok(found, 'session exists');
  return found;
};

test('SessionStart creates an idle card with project, pid, color', () => {
  const s = session(run(ev({ hook_event_name: 'SessionStart', source: 'startup' }, { pid: 4242 })));
  assert.equal(s.status, 'idle');
  assert.equal(s.project, 'proj');
  assert.equal(s.title, 'proj');
  assert.equal(s.pid, 4242);
  assert.match(s.color, /^#[0-9a-f]{6}$/);
  assert.equal(s.progress, undefined);
});

test('UserPromptSubmit sets title once, truncated to 60, status working, clears pending', () => {
  const long = 'x'.repeat(100);
  const state = run(
    ev({ hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'ls' } }),
    ev({ hook_event_name: 'UserPromptSubmit', prompt: long }),
    ev({ hook_event_name: 'UserPromptSubmit', prompt: 'second prompt' }),
  );
  const s = session(state);
  assert.equal(s.title.length, 60);
  assert.equal(s.status, 'working');
  assert.equal(s.pending, undefined);
});

test('UserPromptSubmit title drops markup tags and keeps the project name when nothing readable is left', () => {
  const tagged = session(run(ev({ hook_event_name: 'UserPromptSubmit', prompt: '<agent-message from="ae20d332">fix the login bug</agent-message>' })));
  assert.equal(tagged.title, 'fix the login bug');

  const onlyTags = session(run(
    ev({ hook_event_name: 'UserPromptSubmit', prompt: '<agent-message from="x"></agent-message>' }),
    ev({ hook_event_name: 'UserPromptSubmit', prompt: 'real prompt' }),
  ));
  assert.equal(onlyTags.title, 'real prompt');
});

test('PreToolUse translates activity, sets lastTool, working', () => {
  const s = session(run(ev({ hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: '/a/login.feature' } })));
  assert.equal(s.activity, 'Editing login.feature');
  assert.equal(s.lastTool, 'Edit');
  assert.equal(s.status, 'working');
  assert.equal(s.progress, undefined);
});

test('PreToolUse inside a subagent does not overwrite main activity', () => {
  const state = run(
    ev({ hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: { file_path: '/a/main.ts' } }),
    ev({ hook_event_name: 'PreToolUse', tool_name: 'Grep', tool_input: { pattern: 'x' }, agent_id: 'a1' }),
  );
  assert.equal(session(state).activity, 'Reading main.ts');
});

test('PreToolUse TodoWrite computes real progress and label', () => {
  const todos = [
    { content: 'Plan', status: 'completed', activeForm: 'Planning' },
    { content: 'Draft', status: 'in_progress', activeForm: 'Drafting' },
    { content: 'Ship', status: 'pending', activeForm: 'Shipping' },
  ];
  const s = session(run(ev({ hook_event_name: 'PreToolUse', tool_name: 'TodoWrite', tool_input: { todos } })));
  assert.deepEqual(s.progress, { done: 1, total: 3, label: 'Drafting' });
  assert.equal(s.tasks.length, 3);
});

test('TaskCreated / TaskCompleted drive progress counts', () => {
  const state = run(
    ev({ hook_event_name: 'TaskCreated', task_id: '1', task_subject: 'A' }),
    ev({ hook_event_name: 'TaskCreated', task_id: '2', task_subject: 'B' }),
    ev({ hook_event_name: 'TaskCompleted', task_id: '1', task_subject: 'A' }),
  );
  assert.deepEqual(session(state).progress, { done: 1, total: 2 });
});

test('malformed TodoWrite input does not invent progress', () => {
  const s = session(run(ev({ hook_event_name: 'PreToolUse', tool_name: 'TodoWrite', tool_input: { todos: 'nope' } })));
  assert.equal(s.progress, undefined);
});

test('PostToolUse records lastTool and clears matching pending', () => {
  const state = run(
    ev({ hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'npm test' } }),
    ev({ hook_event_name: 'PostToolUse', tool_name: 'Bash' }),
  );
  const s = session(state);
  assert.equal(s.pending, undefined);
  assert.equal(s.lastTool, 'Bash');
  assert.equal(s.status, 'working');
});

test('PostToolUse for a different tool keeps pending', () => {
  const state = run(
    ev({ hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'ls' } }),
    ev({ hook_event_name: 'PostToolUse', tool_name: 'Read' }),
  );
  assert.ok(session(state).pending);
});

test('PostToolUseFailure logs error and stays working (not failed)', () => {
  const state = run(ev({ hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', error: 'Exit code 1' }));
  assert.equal(session(state).status, 'working');
  const log = state.events[SID] ?? [];
  assert.match(log[log.length - 1]?.summary ?? '', /Exit code 1/);
});

test('Notification permission_prompt sets needs_permission with message', () => {
  const s = session(run(ev({ hook_event_name: 'Notification', notification_type: 'permission_prompt', message: 'Claude needs your permission to use Bash' })));
  assert.equal(s.status, 'needs_permission');
  assert.equal(s.pending?.kind, 'permission');
  assert.match(s.pending?.text ?? '', /permission/);
});

test('Notification permission_prompt keeps richer PermissionRequest pending', () => {
  const state = run(
    ev({ hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'rm -rf x' } }),
    ev({ hook_event_name: 'Notification', notification_type: 'permission_prompt', message: 'generic' }),
  );
  assert.match(session(state).pending?.text ?? '', /rm -rf x/);
});

test('Notification idle_prompt sets needs_input without pending', () => {
  const s = session(run(ev({ hook_event_name: 'Notification', notification_type: 'idle_prompt', message: 'waiting' })));
  assert.equal(s.status, 'needs_input');
  assert.equal(s.pending, undefined);
});

test('Notification elicitation_dialog sets a question pending', () => {
  const s = session(run(ev({ hook_event_name: 'Notification', notification_type: 'elicitation_dialog', message: 'Which DB?' })));
  assert.equal(s.status, 'needs_input');
  assert.equal(s.pending?.kind, 'question');
});

test('unrelated Notification types do not change status', () => {
  const state = run(
    ev({ hook_event_name: 'UserPromptSubmit', prompt: 'go' }),
    ev({ hook_event_name: 'Notification', notification_type: 'auth_success', message: 'ok' }),
  );
  assert.equal(session(state).status, 'working');
});

test('PermissionRequest sets pending with tool and command', () => {
  const s = session(run(ev({ hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'npx render . -o out.mp4' } })));
  assert.equal(s.status, 'needs_permission');
  assert.equal(s.pending?.tool, 'Bash');
  assert.equal(s.pending?.text, 'Bash: npx render . -o out.mp4');
});

test('Stop moves to idle, does not disappear, clears pending', () => {
  const state = run(
    ev({ hook_event_name: 'UserPromptSubmit', prompt: 'go' }),
    ev({ hook_event_name: 'Stop' }),
  );
  const s = session(state);
  assert.equal(s.status, 'idle');
  assert.equal(s.hidden, false);
});

test('StopFailure sets failed with the error type', () => {
  const s = session(run(ev({ hook_event_name: 'StopFailure', error: 'rate_limit' })));
  assert.equal(s.status, 'failed');
  assert.match(s.activity, /rate_limit/);
});

test('SubagentStart adds, SubagentStop marks done, status unchanged', () => {
  const state = run(
    ev({ hook_event_name: 'UserPromptSubmit', prompt: 'go' }),
    ev({ hook_event_name: 'SubagentStart', agent_id: 'a1', agent_type: 'Explore' }),
  );
  assert.deepEqual(session(state).subagents, [{ id: 'a1', type: 'Explore', status: 'running' }]);
  const after = reduce(state, ev({ hook_event_name: 'SubagentStop', agent_id: 'a1', agent_type: 'Explore' }));
  assert.equal(session(after).subagents[0]?.status, 'done');
  assert.equal(session(after).status, 'working');
});

test('SessionEnd sets done with reason and keeps the card', () => {
  const s = session(run(ev({ hook_event_name: 'SessionEnd', reason: 'prompt_input_exit' })));
  assert.equal(s.status, 'done');
  assert.equal(s.endReason, 'prompt_input_exit');
  assert.equal(s.hidden, false);
});

test('new SessionStart with same pid hides the superseded finished card', () => {
  const state = run(
    ev({ hook_event_name: 'SessionStart', session_id: 'old' }, { pid: 77 }),
    ev({ hook_event_name: 'SessionEnd', session_id: 'old', reason: 'clear' }),
    ev({ hook_event_name: 'SessionStart', session_id: 'new', source: 'clear' }, { pid: 77 }),
  );
  assert.equal(session(state, 'old').hidden, true);
  assert.equal(session(state, 'new').hidden, false);
});

test('events for an unknown session create the card implicitly', () => {
  const s = session(run(ev({ hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: {} })));
  assert.equal(s.project, 'proj');
});

test('hide removes from view only; a new permission request brings it back', () => {
  const hidden = hideSession(run(ev({ hook_event_name: 'UserPromptSubmit', prompt: 'go' })), SID);
  assert.equal(session(hidden).hidden, true);
  assert.equal(session(hidden).status, 'working');
  const back = reduce(hidden, ev({ hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'x' } }));
  assert.equal(session(back).hidden, false);
});

test('liveness: dead pid => done "Process closed"', () => {
  const state = run(ev({ hook_event_name: 'UserPromptSubmit', prompt: 'go' }, { pid: 999 }));
  const after = applyLiveness(state, clock + 1000, () => false);
  assert.equal(session(after).status, 'done');
  assert.equal(session(after).activity, 'Process closed');
});

test('liveness: working session silent for 10min with live pid => stale', () => {
  const state = run(ev({ hook_event_name: 'UserPromptSubmit', prompt: 'go' }, { pid: 999 }));
  const after = applyLiveness(state, clock + STALE_AFTER_MS + 1, () => true);
  assert.equal(session(after).status, 'stale');
});

test('liveness: idle or waiting sessions are never marked stale', () => {
  const state = run(ev({ hook_event_name: 'Stop' }, { pid: 999 }));
  const after = applyLiveness(state, clock + STALE_AFTER_MS * 5, () => true);
  assert.equal(after, state);
});

test('reducer does not mutate its input and caps the event log at 200', () => {
  let state = run(ev({ hook_event_name: 'SessionStart' }));
  const snapshot = JSON.stringify(state);
  reduce(state, ev({ hook_event_name: 'Stop' }));
  assert.equal(JSON.stringify(state), snapshot);
  for (let i = 0; i < 250; i++) state = reduce(state, ev({ hook_event_name: 'PostToolUse', tool_name: 'Read' }));
  assert.equal((state.events[SID] ?? []).length, 200);
});

test('windowId from the hook env is stored on the session and survives later events', () => {
  const state = run(
    ev({ hook_event_name: 'SessionStart' }, { windowId: 'win-1' }),
    ev({ hook_event_name: 'Stop' }),
  );
  assert.equal(session(state).windowId, 'win-1');
});

test('a tag cut off by the 200-char prompt limit (no closing ">") is dropped too', () => {
  const cut = session(run(ev({ hook_event_name: 'UserPromptSubmit', prompt: 'review the PR <agent-message from="ae20d332" summary="a very long summary that was cut' })));
  assert.equal(cut.title, 'review the PR');
});

test('a title saved with markup (before tag stripping existed) is re-derived from the next prompt', () => {
  const state = run(ev({ hook_event_name: 'UserPromptSubmit', prompt: 'ignored' }));
  const id = Object.keys(state.sessions)[0]!;
  const dirty = { ...state, sessions: { [id]: { ...state.sessions[id]!, title: '<agent-message from="ae2"> [Subagent hand-bac…', titled: true } } };
  const next = reduce(dirty, ev({ hook_event_name: 'UserPromptSubmit', prompt: 'run the smoke suite' }));
  assert.equal(next.sessions[id]!.title, 'run the smoke suite');
});

test('cleanStoredTitle strips markup from a title already on disk and leaves clean titles alone', () => {
  assert.equal(cleanStoredTitle('<agent-message from="ae2"> [Subagent hand-bac…'), '[Subagent hand-bac…');
  assert.equal(cleanStoredTitle('fix the login bug'), 'fix the login bug');
  assert.equal(cleanStoredTitle('a < b and c > d'), 'a < b and c > d', 'plain comparison signs are not tags');
});
