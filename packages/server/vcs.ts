import {
  type VcsType,
  type VcsRuntime,
  type VcsProvider,
  type CommandResult,
  detectVcsType,
  createVcsProvider,
} from "@plannotator/shared/vcs";

export type {
  VcsType,
  VcsProvider,
  VcsRuntime,
  VcsContext,
  CommandResult,
  DiffType,
  DiffResult,
  DiffOption,
  WorktreeInfo,
} from "@plannotator/shared/vcs";

export { parseWorktreeDiffType, validateFilePath } from "@plannotator/shared/review-core";

function createBunVcsRuntime(): VcsRuntime {
  return {
    async runCmd(
      cmd: string,
      args: string[],
      options?: { cwd?: string },
    ): Promise<CommandResult> {
      const proc = Bun.spawn([cmd, ...args], {
        cwd: options?.cwd,
        stdout: "pipe",
        stderr: "pipe",
      });

      const [stdout, stderr, exitCode] = await Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
        proc.exited,
      ]);

      return { stdout, stderr, exitCode };
    },

    async readTextFile(path: string): Promise<string | null> {
      try {
        return await Bun.file(path).text();
      } catch {
        return null;
      }
    },
  };
}

let cachedProvider: VcsProvider | null = null;

export async function getVcsProvider(cwd?: string): Promise<VcsProvider> {
  if (cachedProvider) return cachedProvider;

  const runtime = createBunVcsRuntime();
  const type = await detectVcsType(runtime, cwd);
  cachedProvider = await createVcsProvider(type, runtime);
  return cachedProvider;
}
