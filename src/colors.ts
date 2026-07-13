export interface Palette {
  red(s: string): string;
  green(s: string): string;
  yellow(s: string): string;
  cyan(s: string): string;
  dim(s: string): string;
  bold(s: string): string;
}

const ESC = '\u001b';

const wrap =
  (open: number, close: number) =>
  (s: string): string =>
    `${ESC}[${open}m${s}${ESC}[${close}m`;

const identity = (s: string): string => s;

/** ANSI color helpers; when `enabled` is false every function is a no-op. */
export function palette(enabled: boolean): Palette {
  if (!enabled) {
    return { red: identity, green: identity, yellow: identity, cyan: identity, dim: identity, bold: identity };
  }
  return {
    red: wrap(31, 39),
    green: wrap(32, 39),
    yellow: wrap(33, 39),
    cyan: wrap(36, 39),
    dim: wrap(2, 22),
    bold: wrap(1, 22),
  };
}

/** CLI color resolution: explicit flags beat NO_COLOR/FORCE_COLOR, which beat TTY detection. */
export function resolveColor(
  flags: { color?: boolean; noColor?: boolean },
  env: Record<string, string | undefined>,
  isTTY: boolean,
): boolean {
  if (flags.color) return true;
  if (flags.noColor) return false;
  if (env.NO_COLOR !== undefined && env.NO_COLOR !== '') return false;
  if (env.FORCE_COLOR !== undefined && env.FORCE_COLOR !== '' && env.FORCE_COLOR !== '0') return true;
  return isTTY;
}
