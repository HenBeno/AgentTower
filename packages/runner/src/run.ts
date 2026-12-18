import { BrokerClient, summarizeRequest, toPermissionResult, type Json, type PermissionResult } from './bridge';

/** The slice of @anthropic-ai/claude-agent-sdk we use (typed locally so the SDK stays optional). */
export type CanUseTool = (toolName: string, input: Json, options: { signal: AbortSignal; toolUseID?: string }) => Promise<PermissionResult>;

export interface SdkMessage {
  type: string;
  subtype?: string;
  session_id?: string;
  is_error?: boolean;
  result?: string;
}

/** One user turn in the SDK's streaming-input mode. */
export interface UserTurn {
  type: 'user';
  message: { role: 'user'; content: string };
  parent_tool_use_id: null;
}

export interface Sdk {
  query(args: {
    prompt: string | AsyncIterable<UserTurn>;
    options: { cwd: string; canUseTool: CanUseTool; abortController: AbortController; permissionMode: 'default'; settingSources: string[] };
  }): AsyncIterable<SdkMessage>;
}

export interface RunInput {
  runId: string;
  cwd: string;
  prompt: string;
}

const IDLE_END_MS = 30 * 60 * 1000;
const FAIL_CLOSED = 'Agent Tower is unavailable, so this action was not approved';

const turn = (text: string): UserTurn => ({ type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null });

/** The first prompt, then every follow-up typed in the widget. Ends on abort, collector loss, or 30 idle minutes. */
async function* userTurns(first: string, runId: string, client: BrokerClient, abort: AbortController): AsyncGenerator<UserTurn> {
  yield turn(first);
  let lastActivity = Date.now();
  while (!abort.signal.aborted) {
    let texts: string[];
    try {
      texts = await client.nextMessages(runId, abort.signal);
    } catch {
      return;
    }
    if (texts.length === 0 && Date.now() - lastActivity > IDLE_END_MS) return;
    if (texts.length > 0) lastActivity = Date.now();
    for (const text of texts) yield turn(text);
  }
}

/**
 * Runs one Claude session through the Agent SDK. Every approval request and question is sent to the
 * collector, and the session waits for the user's decision made in the widget.
 */
export async function runSession(sdk: Sdk, client: BrokerClient, input: RunInput, abort: AbortController): Promise<'finished' | 'failed' | 'stopped'> {
  let sessionId = `run:${input.runId}`;

  const canUseTool: CanUseTool = async (toolName, toolInput, options) => {
    const questions = toolName === 'AskUserQuestion' ? toolInput.questions : undefined;
    let requestId: string;
    try {
      requestId = await client.createRequest({ sessionId, toolName, summary: summarizeRequest(toolName, toolInput), toolInput, ...(questions ? { questions } : {}) });
    } catch {
      return { behavior: 'deny', message: FAIL_CLOSED }; // never approve when nobody can be asked
    }
    try {
      const outcome = await client.waitForDecision(requestId, options.signal);
      if (!outcome.decision) return { behavior: 'deny', message: 'The request was cancelled' };
      return toPermissionResult(outcome.decision, toolName, toolInput);
    } catch {
      await client.cancel(requestId);
      return { behavior: 'deny', message: options.signal.aborted ? 'The session was stopped' : FAIL_CLOSED };
    }
  };

  try {
    for await (const message of sdk.query({
      prompt: userTurns(input.prompt, input.runId, client, abort),
      options: { cwd: input.cwd, canUseTool, abortController: abort, permissionMode: 'default', settingSources: ['user', 'project', 'local'] },
    })) {
      if (message.type === 'system' && message.subtype === 'init' && message.session_id) {
        sessionId = message.session_id;
        await client.report(input.runId, { sessionId, status: 'running' });
      }
      if (message.type === 'result') {
        const failed = message.is_error === true || (message.subtype !== undefined && message.subtype !== 'success');
        if (failed) {
          await client.report(input.runId, { status: 'failed', error: message.subtype ?? 'error' });
          return 'failed';
        }
        await client.report(input.runId, { status: 'idle' }); // turn done: the widget may send a follow-up
      }
    }
    await client.report(input.runId, { status: 'finished' });
    return 'finished';
  } catch (error) {
    if (abort.signal.aborted) return 'stopped';
    await client.report(input.runId, { status: 'failed', error: (error as Error).message.slice(0, 300) });
    return 'failed';
  }
}
