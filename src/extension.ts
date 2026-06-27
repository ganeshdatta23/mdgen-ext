import * as vscode from "vscode";
import { Logger } from "./utils/Logger";
import { runGenerateMarkdown } from "./commands/generateMarkdown";

let statusBar: vscode.StatusBarItem | undefined;

export function activate(context: vscode.ExtensionContext): void {
  const channel = vscode.window.createOutputChannel("Project To Markdown");
  Logger.init(channel);
  Logger.info(`Project To Markdown activated (v${context.extension?.packageJSON?.version ?? "dev"}).`);
  context.subscriptions.push(channel);

  context.subscriptions.push(
    vscode.commands.registerCommand("projectToMarkdown.generate", () => runGenerateMarkdown()),
    vscode.commands.registerCommand("projectToMarkdown.generateFromExplorer", (uri?: vscode.Uri) =>
      runGenerateMarkdown({ preselectedSource: uri }),
    ),
  );

  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBar.command = "projectToMarkdown.generate";
  statusBar.text = "$(markdown) Project → MD";
  statusBar.tooltip = "Generate Markdown documentation for a project";
  statusBar.show();
  context.subscriptions.push(statusBar);
}

export function deactivate(): void {
  statusBar?.dispose();
}