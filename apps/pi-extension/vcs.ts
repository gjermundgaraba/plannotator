// @generated — DO NOT EDIT. Source: packages/shared/vcs.ts
import type { DiffType, DiffResult, DiffOption, WorktreeInfo } from "./review-core";

export type VcsType = "git" | "jj";

export interface CommandResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export interface VcsRuntime {
  runCmd(
    cmd: string,
    args: string[],
    options?: { cwd?: string },
  ): Promise<CommandResult>;
  readTextFile(path: string): Promise<string | null>;
}

export interface VcsContext {
  vcsType: VcsType;
  currentBranch: string;
  defaultBranch: string;
  diffOptions: DiffOption[];
  worktrees: WorktreeInfo[];
  cwd?: string;
}

export interface VcsProvider {
  type: VcsType;

  getContext(cwd?: string): Promise<VcsContext>;
  runDiff(
    diffType: DiffType,
    defaultRef: string,
    cwd?: string,
  ): Promise<DiffResult>;
  getFileContentsForDiff(
    diffType: DiffType,
    defaultRef: string,
    filePath: string,
    oldPath?: string,
    cwd?: string,
  ): Promise<{ oldContent: string | null; newContent: string | null }>;

  stageFile?(filePath: string, cwd?: string): Promise<void>;
  unstageFile?(filePath: string, cwd?: string): Promise<void>;

  getRoot(cwd?: string): Promise<string | null>;
  getRemoteUrl(cwd?: string): Promise<string | null>;
  getCurrentRef(cwd?: string): Promise<string>;
}

export type { DiffType, DiffResult, DiffOption, WorktreeInfo };

export async function detectVcsType(
  runtime: VcsRuntime,
  cwd?: string,
): Promise<VcsType> {
  const envOverride = process.env.PLANNOTATOR_VCS;
  if (envOverride === "git" || envOverride === "jj") return envOverride;

  const result = await runtime.runCmd("jj", ["root"], { cwd });
  if (result.exitCode === 0) return "jj";

  return "git";
}

export async function createVcsProvider(
  type: VcsType,
  runtime: VcsRuntime,
): Promise<VcsProvider> {
  if (type === "jj") {
    const { createJjProvider } = await import("./vcs-jj");
    return createJjProvider(runtime);
  }
  const { createGitProvider } = await import("./vcs-git");
  return createGitProvider(runtime);
}
