import type * as vscode from "vscode";

/**
 * Thin wrapper around a VS Code OutputChannel with optional console fallback
 * (used by unit tests where the VS Code API is not available).
 *
 * We only use the vscode types here — never a runtime import — so this module
 * stays loadable in plain Node.js (mocha unit tests, future CLI).
 */
export class Logger {
  private static channel: vscode.OutputChannel | undefined;
  private static useConsole = false;

  static init(channel: vscode.OutputChannel): void {
    Logger.channel = channel;
  }

  static useConsoleFallback(): void {
    Logger.useConsole = true;
  }

  static show(): void {
    Logger.channel?.show(true);
  }

  static info(message: string): void {
    Logger.write("INFO ", message);
  }

  static warn(message: string): void {
    Logger.write("WARN ", message);
  }

  static error(message: string, err?: unknown): void {
    const detail = err instanceof Error ? `: ${err.message}` : err ? `: ${String(err)}` : "";
    Logger.write("ERROR", `${message}${detail}`);
  }

  private static write(level: string, message: string): void {
    const ts = new Date().toISOString();
    const line = `[${ts}] ${level} ${message}`;
    if (Logger.channel) {
      Logger.channel.appendLine(line);
    } else if (Logger.useConsole) {
      // eslint-disable-next-line no-console
      console.log(line);
    }
  }
}