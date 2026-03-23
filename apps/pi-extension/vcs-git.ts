// @generated — DO NOT EDIT. Source: packages/shared/vcs-git.ts
import type { VcsProvider, VcsRuntime, VcsContext } from "./vcs";
import type { DiffType, DiffResult, ReviewGitRuntime } from "./review-core";
import {
  getCurrentBranch,
  getGitContext,
  runGitDiff,
  getFileContentsForDiff as getFileContentsCore,
  gitAddFile,
  gitResetFile,
} from "./review-core";

function toGitRuntime(runtime: VcsRuntime): ReviewGitRuntime {
  return {
    runGit: (args, opts) => runtime.runCmd("git", args, opts),
    readTextFile: (path) => runtime.readTextFile(path),
  };
}

export function createGitProvider(runtime: VcsRuntime): VcsProvider {
  const gitRuntime = toGitRuntime(runtime);

  return {
    type: "git",

    getContext(cwd?: string): Promise<VcsContext> {
      return getGitContext(gitRuntime, cwd);
    },

    runDiff(
      diffType: DiffType,
      defaultRef: string,
      cwd?: string,
    ): Promise<DiffResult> {
      return runGitDiff(gitRuntime, diffType, defaultRef, cwd);
    },

    getFileContentsForDiff(
      diffType: DiffType,
      defaultRef: string,
      filePath: string,
      oldPath?: string,
      cwd?: string,
    ) {
      return getFileContentsCore(
        gitRuntime,
        diffType,
        defaultRef,
        filePath,
        oldPath,
        cwd,
      );
    },

    async stageFile(filePath: string, cwd?: string) {
      await gitAddFile(gitRuntime, filePath, cwd);
    },

    async unstageFile(filePath: string, cwd?: string) {
      await gitResetFile(gitRuntime, filePath, cwd);
    },

    async getRoot(cwd?: string): Promise<string | null> {
      const result = await runtime.runCmd(
        "git",
        ["rev-parse", "--show-toplevel"],
        { cwd },
      );
      return result.exitCode === 0 ? result.stdout.trim() : null;
    },

    async getRemoteUrl(cwd?: string): Promise<string | null> {
      const result = await runtime.runCmd(
        "git",
        ["remote", "get-url", "origin"],
        { cwd },
      );
      return result.exitCode === 0 ? result.stdout.trim() || null : null;
    },

    async getCurrentRef(cwd?: string): Promise<string> {
      return getCurrentBranch(gitRuntime, cwd);
    },
  };
}
