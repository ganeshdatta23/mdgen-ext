import * as path from "path";
import * as vscode from "vscode";
import type { Configuration, FileEntry, ProcessedFile } from "../types/Configuration";
import { SettingsService } from "../services/SettingsService";
import { FileScanner } from "../services/FileScanner";
import { MarkdownGenerator } from "../services/MarkdownGenerator";
import { ManifestService } from "../services/ManifestService";
import { DependencyAnalyzer } from "../services/DependencyAnalyzer";
import { IncrementalCache } from "../services/IncrementalCache";
import { buildTree } from "../utils/TreeUtils";
import { Logger } from "../utils/Logger";
import { formatDuration } from "../utils/FileUtils";
import { CancelledError } from "../utils/Cancellation";

export interface CommandOptions {
  /** Optional preselected source folder (e.g. Explorer right-click). */
  preselectedSource?: vscode.Uri;
}

/** Pick a folder via showOpenDialog with an explicit label. */
async function pickFolder(label: string, defaultUri?: vscode.Uri): Promise<vscode.Uri | undefined> {
  const picked = await vscode.window.showOpenDialog({
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    openLabel: label,
    defaultUri,
  });
  return picked?.[0];
}

export async function runGenerateMarkdown(opts: CommandOptions = {}): Promise<void> {
  Logger.show();

  const sourceUri = opts.preselectedSource
    ?? (await pickFolder("Select Source Folder", vscode.workspace.workspaceFolders?.[0]?.uri));
  if (!sourceUri) {
    Logger.info("User cancelled at source folder selection.");
    return;
  }

  const outputUri = await pickFolder("Select Output Folder", sourceUri);
  if (!outputUri) {
    Logger.info("User cancelled at output folder selection.");
    return;
  }

  const sourceDir = sourceUri.fsPath;
  const outputDir = outputUri.fsPath;
  const projectName = sanitizeProjectName(path.basename(sourceDir));
  const config = SettingsService.load();

  Logger.info(`Source:  ${sourceDir}`);
  Logger.info(`Output:  ${outputDir}`);
  Logger.info(`Project: ${projectName}`);

  await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: `Project To Markdown — ${projectName}`,
      cancellable: true,
    },
    async (progress, token) => {
      const start = Date.now();
      try {
        await execute({ projectName, sourceDir, outputDir, config }, progress, token);
        const elapsed = Date.now() - start;
        Logger.info(`Completed in ${formatDuration(elapsed)}`);
        const open = "Open Output";
        const choice = await vscode.window.showInformationMessage(
          `Project To Markdown finished in ${formatDuration(elapsed)}.`,
          open,
        );
        if (choice === open) {
          await vscode.commands.executeCommand("revealFileInOS", outputUri);
        }
      } catch (err) {
        if (err instanceof CancelledError) {
          Logger.warn("Operation cancelled.");
          vscode.window.showWarningMessage("Project To Markdown: cancelled.");
          return;
        }
        Logger.error("Generation failed", err);
        vscode.window.showErrorMessage(`Project To Markdown failed: ${(err as Error).message}`);
      }
    },
  );
}

async function execute(
  ctx: { projectName: string; sourceDir: string; outputDir: string; config: Configuration },
  progress: vscode.Progress<{ message?: string; increment?: number }>,
  token: vscode.CancellationToken,
): Promise<void> {
  const { projectName, sourceDir, outputDir, config } = ctx;

  progress.report({ message: "Scanning…" });

  // Phase 1: lightweight scan to gather metadata for the tree.
  const treePaths: string[] = [];
  let scannedDirs = 0;
  let skippedCount = 0;
  let binaryCount = 0;

  const metaScanner = new FileScanner(sourceDir, config, token);
  const entries: FileEntry[] = [];
  await metaScanner.scan({
    onDir: () => { scannedDirs++; },
    onFile: (f) => { entries.push(f); treePaths.push(f.relPath); },
    onSkip: (f) => {
      skippedCount++;
      if (f.skipped === "binary") binaryCount++;
    },
    onProgress: (p) => {
      progress.report({ message: `Scanning ${p.filesSeen} files… ${p.currentPath}` });
    },
  });

  Logger.info(`Discovered ${entries.length} eligible files.`);

  const treeText = config.generateTree ? buildTree(projectName, treePaths) : undefined;
  const dependencies = config.analyzeDependencies
    ? await DependencyAnalyzer.analyze(sourceDir)
    : undefined;

  const cache = config.incremental ? new IncrementalCache(outputDir, projectName) : undefined;
  await cache?.load();

  const gen = new MarkdownGenerator({
    projectName, sourceDir, outputDir, config, treeText, dependencies, cache, token,
  });
  await gen.begin();

  const total = entries.length || 1;
  let processed = 0;

  for (const entry of entries) {
    if (token.isCancellationRequested) throw new CancelledError();
    await gen.addFile(entry);
    processed++;
    if (processed % 25 === 0 || processed === total) {
      const pct = (processed / total) * 100;
      progress.report({
        message: `Writing ${processed}/${total} — ${entry.relPath}`,
        increment: (1 / total) * 100,
      });
      Logger.info(`Progress: ${processed}/${total} (${pct.toFixed(1)}%)`);
    }
  }

  const result = await gen.finish({
    totalDirs: scannedDirs,
    skippedFiles: skippedCount,
    binaryFiles: binaryCount,
  });

  await cache?.save();

  if (config.writeManifest) {
    const p = await ManifestService.writeManifest(outputDir, projectName, result.processed);
    Logger.info(`Wrote manifest: ${p}`);
  }
  if (config.writeSummary) {
    const p = await ManifestService.writeSummary(outputDir, projectName, result.stats);
    Logger.info(`Wrote summary: ${p}`);
  }
  if (config.writeSearchIndex) {
    const p = await ManifestService.writeSearchIndex(outputDir, projectName, result.processed);
    Logger.info(`Wrote search index: ${p}`);
  }
  for (const c of result.chunks) Logger.info(`Saved markdown: ${c}`);

  // Helpful summary for the user.
  void summarize(result.processed, result.chunks.length);
}

function summarize(files: ProcessedFile[], chunks: number): void {
  const included = files.filter((f) => !f.skipped).length;
  Logger.info(`Summary: ${included} files written across ${chunks} chunk(s).`);
}

function sanitizeProjectName(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9._\-]/g, "-").replace(/^-+|-+$/g, "");
  return cleaned || "project";
}