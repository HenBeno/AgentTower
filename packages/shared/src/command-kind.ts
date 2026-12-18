/**
 * Names what an approval request will do, so the widget can show a typed badge ("Git push · force"),
 * a plain sentence ("Push release/2.4 to origin, replacing remote history") and a verb on the button.
 * Pure and defensive: input is external data, and nothing here may throw.
 */
import { baseName, hostOf, simpleCommand, splitShell, type SimpleCommand } from './shell-words';
import { info, type CommandInfo, type CommandTone } from './command-info';
import { shellHandlers } from './shell-kinds';

export { splitShell } from './shell-words';
export type { CommandInfo, CommandKind, CommandTone } from './command-info';

const TONE_RANK: Record<CommandTone, number> = { normal: 0, caution: 1, danger: 2 };

function generic(cmd: SimpleCommand): CommandInfo {
  return info('shell', 'Shell', 'normal', `Run ${cmd.program}`);
}

function classifySegment(words: readonly string[]): CommandInfo | undefined {
  const cmd = simpleCommand(words);
  if (!cmd) return undefined;
  const handler = shellHandlers[cmd.program];
  const result = (handler ? handler(cmd) : undefined) ?? generic(cmd);
  return cmd.sudo ? { ...result, tone: 'danger', label: `${result.label} · admin` } : result;
}

/** The segment that matters most: highest tone; read-only steps (cd, ls) lose ties; later steps win remaining ties. */
function significance(c: CommandInfo): number {
  return TONE_RANK[c.tone] * 10 + (c.kind === 'read' ? 0 : 1);
}

export function classifyShell(command: string): CommandInfo {
  const found = splitShell(command).map(classifySegment).filter((c): c is CommandInfo => c !== undefined);
  if (found.length === 0) return info('shell', 'Shell', 'normal', 'Run a shell command');
  return found.reduce((best, c) => (significance(c) >= significance(best) ? c : best));
}

const RISKY_TOOL_WORDS = /run|delete|remove|drop|send|post|create|write|update|merge|push|deploy|publish|trigger/i;

function classifyMcp(toolName: string): CommandInfo {
  const [, server = 'server', ...rest] = toolName.split('__');
  const tool = rest.join('__').replace(new RegExp(`^${server}_`), '').replace(/[_-]+/g, ' ').trim();
  return info('mcp', `MCP · ${server}`, RISKY_TOOL_WORDS.test(tool) ? 'caution' : 'normal', `Use ${server} ${tool}`.trim());
}

const str = (value: unknown): string => (typeof value === 'string' ? value : '');

export function classifyCommand(toolName: string, input: unknown): CommandInfo {
  const fields = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
  const file = baseName(str(fields.file_path) || str(fields.notebook_path) || 'a file');
  switch (toolName) {
    case 'Bash':
    case 'PowerShell':
      return classifyShell(str(fields.command));
    case 'Edit':
    case 'MultiEdit':
    case 'NotebookEdit':
      return info('edit', 'Edit file', 'normal', `Edit ${file}`, 'Allow edit');
    case 'Write':
      return info('edit', 'Write file', 'normal', `Write ${file}`, 'Allow write');
    case 'Read':
    case 'Glob':
    case 'Grep':
      return info('read', 'Read files', 'normal', 'Look at files');
    case 'WebFetch':
      return info('web', 'Web', 'normal', `Open ${hostOf(str(fields.url)) ?? 'a web page'}`);
    case 'WebSearch':
      return info('web', 'Web search', 'normal', `Search the web for "${str(fields.query)}"`);
    case 'Task':
    case 'Agent':
      return info('agent', 'Subagent', 'normal', `Start a subagent${str(fields.description) ? `: ${str(fields.description)}` : ''}`);
    case 'ExitPlanMode':
      return info('plan', 'Plan', 'normal', 'Approve the plan and start working', 'Approve plan');
    case 'AskUserQuestion':
      return info('question', 'Question', 'normal', 'Answer a question');
    default:
      return toolName.startsWith('mcp__') ? classifyMcp(toolName) : info('tool', toolName || 'Tool', 'normal', `Use ${toolName || 'a tool'}`);
  }
}
