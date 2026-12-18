/** Shape of a classified approval request (see command-kind.ts). */
export type CommandTone = 'normal' | 'caution' | 'danger';
export type CommandKind =
  | 'git' | 'github' | 'node' | 'python' | 'docker' | 'kubernetes' | 'terraform' | 'network' | 'delete' | 'files'
  | 'remote' | 'system' | 'build' | 'read' | 'shell' | 'edit' | 'web' | 'mcp' | 'agent' | 'plan' | 'question' | 'tool';

export interface CommandInfo {
  kind: CommandKind;
  /** Badge text, e.g. "Git push · force". */
  label: string;
  tone: CommandTone;
  /** One plain sentence: what happens if you allow it. */
  action: string;
  /** Button text, e.g. "Allow push". */
  allowLabel: string;
}

export function info(kind: CommandKind, label: string, tone: CommandTone, action: string, allowLabel = 'Allow'): CommandInfo {
  return { kind, label, tone, action, allowLabel };
}
