// @generated — DO NOT EDIT. Source: packages/shared/vcs-jj.ts
import { resolve as resolvePath } from "node:path";
import type {
  VcsProvider,
  VcsRuntime,
  VcsContext,
  DiffType,
  DiffResult,
  DiffOption,
  WorktreeInfo,
} from "./vcs";
import { parseWorktreeDiffType } from "./review-core";

export function createJjProvider(runtime: VcsRuntime): VcsProvider {
  async function jj(
    args: string[],
    cwd?: string,
  ) {
    return runtime.runCmd("jj", args, { cwd });
  }

  async function getBookmarks(cwd?: string): Promise<string> {
    const result = await jj(
      ["log", "-r", "@", "--no-graph", "-T", 'bookmarks.join(",")'],
      cwd,
    );
    if (result.exitCode !== 0) return "@";
    const first = result.stdout.trim().split(",")[0];
    return first || "@";
  }

  async function trunkResolvable(cwd?: string): Promise<boolean> {
    const result = await jj(
      ["log", "-r", "trunk()", "--no-graph", "-T", '""', "--limit", "1"],
      cwd,
    );
    return result.exitCode === 0;
  }

  return {
    type: "jj",

    async getContext(cwd?: string): Promise<VcsContext> {
      const [currentBranch, hasTrunk] = await Promise.all([
        getBookmarks(cwd),
        trunkResolvable(cwd),
      ]);

      const diffOptions: DiffOption[] = [
        { id: "uncommitted", label: "Working copy changes" },
        { id: "last-commit", label: "Parent change (@-)" },
      ];

      if (hasTrunk) {
        diffOptions.push({ id: "branch", label: "vs trunk()" });
      }

      const worktrees = await getWorkspaces(cwd);

      return {
        vcsType: "jj",
        currentBranch,
        defaultBranch: "trunk()",
        diffOptions,
        worktrees,
        cwd,
      };
    },

    async runDiff(
      diffType: DiffType,
      defaultRef: string,
      externalCwd?: string,
    ): Promise<DiffResult> {
      let cwd: string | undefined = externalCwd;
      let effectiveDiffType = diffType as string;

      if (diffType.startsWith("worktree:")) {
        const parsed = parseWorktreeDiffType(diffType);
        if (!parsed) {
          return {
            patch: "",
            label: "Workspace error",
            error: "Could not parse workspace diff type",
          };
        }
        cwd = parsed.path;
        effectiveDiffType = parsed.subType;
      }

      let args: string[];
      let label: string;

      switch (effectiveDiffType) {
        case "uncommitted":
          args = ["diff", "--git"];
          label = "Working copy changes";
          break;
        case "last-commit":
          args = ["diff", "-r", "@-", "--git"];
          label = "Parent change (@-)";
          break;
        case "branch":
          args = ["diff", "--from", defaultRef, "--to", "@", "--git"];
          label = `Changes vs ${defaultRef}`;
          break;
        case "staged":
        case "unstaged":
          return { patch: "", label: "" };
        default:
          return { patch: "", label: "Unknown diff type" };
      }

      try {
        const result = await jj(args, cwd);
        if (result.exitCode !== 0) {
          const stderr = result.stderr.trim();
          const firstLine =
            stderr.split("\n").find((l) => l.trim().length > 0) ?? stderr;
          return {
            patch: "",
            label: `Error: ${effectiveDiffType}`,
            error:
              firstLine.length > 200
                ? firstLine.slice(0, 200) + "…"
                : firstLine,
          };
        }

        if (cwd) {
          const bookmark = await getBookmarks(cwd);
          label =
            bookmark !== "@"
              ? `${bookmark}: ${label}`
              : `${cwd.split("/").pop()}: ${label}`;
        }

        return { patch: result.stdout, label };
      } catch (error) {
        const msg =
          error instanceof Error ? error.message : String(error);
        return { patch: "", label: `Error: ${effectiveDiffType}`, error: msg };
      }
    },

    async getFileContentsForDiff(
      diffType: DiffType,
      defaultRef: string,
      filePath: string,
      oldPath?: string,
      cwd?: string,
    ) {
      const oldFilePath = oldPath || filePath;

      let effectiveDiffType = diffType as string;
      if (diffType.startsWith("worktree:")) {
        const parsed = parseWorktreeDiffType(diffType);
        if (!parsed) return { oldContent: null, newContent: null };
        cwd = parsed.path;
        effectiveDiffType = parsed.subType;
      }

      async function jjShow(
        rev: string,
        path: string,
      ): Promise<string | null> {
        const result = await jj(["file", "show", path, "-r", rev], cwd);
        return result.exitCode === 0 ? result.stdout : null;
      }

      async function readWorkingTree(
        path: string,
      ): Promise<string | null> {
        const fullPath = cwd ? resolvePath(cwd, path) : path;
        return runtime.readTextFile(fullPath);
      }

      switch (effectiveDiffType) {
        case "uncommitted":
          return {
            oldContent: await jjShow("@-", oldFilePath),
            newContent: await readWorkingTree(filePath),
          };
        case "last-commit":
          return {
            oldContent: await jjShow("@--", oldFilePath),
            newContent: await jjShow("@-", filePath),
          };
        case "branch":
          return {
            oldContent: await jjShow(defaultRef, oldFilePath),
            newContent: await jjShow("@", filePath),
          };
        default:
          return { oldContent: null, newContent: null };
      }
    },

    async getRoot(cwd?: string): Promise<string | null> {
      const result = await jj(["root"], cwd);
      return result.exitCode === 0 ? result.stdout.trim() : null;
    },

    async getRemoteUrl(cwd?: string): Promise<string | null> {
      const result = await jj(["git", "remote", "list"], cwd);
      if (result.exitCode !== 0) return null;
      for (const line of result.stdout.trim().split("\n")) {
        const parts = line.split(/\s+/);
        if (parts[0] === "origin" && parts[1]) return parts[1];
      }
      return null;
    },

    async getCurrentRef(cwd?: string): Promise<string> {
      return getBookmarks(cwd);
    },
  };

  async function getWorkspaces(cwd?: string): Promise<WorktreeInfo[]> {
    const result = await jj(["workspace", "list"], cwd);
    if (result.exitCode !== 0) return [];

    const entries: WorktreeInfo[] = [];
    const root = await jj(["root"], cwd);
    const currentRoot = root.exitCode === 0 ? root.stdout.trim() : null;

    for (const line of result.stdout.trim().split("\n")) {
      if (!line.trim()) continue;
      // Format: "name: <change-id> <description>"
      const match = line.match(/^(\S+):\s+(\S+)/);
      if (!match) continue;
      const [, name, changeId] = match;

      // Workspace path is root/name for non-default, root for default
      const wsPath =
        name === "default" && currentRoot
          ? currentRoot
          : currentRoot
            ? resolvePath(currentRoot, name)
            : name;

      if (wsPath === currentRoot) continue;

      entries.push({
        path: wsPath,
        branch: name,
        head: changeId,
      });
    }

    return entries;
  }
}
