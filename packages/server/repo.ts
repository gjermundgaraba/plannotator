/**
 * Repository Info Detection
 *
 * Detects org/repo from git remote with fallback chain.
 * Priority: org/repo from remote → repo name → directory name
 */

import { $ } from "bun";

export interface RepoInfo {
  /** Display string (e.g., "backnotprop/plannotator" or "my-project") */
  display: string;
  /** Current git branch (if in a git repo) */
  branch?: string;
}

/**
 * Parse org/repo from a git remote URL
 *
 * Handles:
 * - SSH: git@github.com:org/repo.git
 * - HTTPS: https://github.com/org/repo.git
 * - SSH with port: ssh://git@github.com:22/org/repo.git
 */
function parseRemoteUrl(url: string): string | null {
  if (!url) return null;

  // SSH format: git@github.com:org/repo.git
  const sshMatch = url.match(/:([^/]+\/[^/]+?)(?:\.git)?$/);
  if (sshMatch) return sshMatch[1];

  // HTTPS format: https://github.com/org/repo.git
  const httpsMatch = url.match(/\/([^/]+\/[^/]+?)(?:\.git)?$/);
  if (httpsMatch) return httpsMatch[1];

  return null;
}

/**
 * Get directory name from path
 */
function getDirName(path: string): string | null {
  if (!path) return null;
  const trimmed = path.trim().replace(/\/+$/, "");
  const parts = trimmed.split("/");
  return parts[parts.length - 1] || null;
}

async function getCurrentBranchOrBookmark(): Promise<string | undefined> {
  // Try jj first
  try {
    const jjResult = await $`jj log -r @ --no-graph -T 'bookmarks.join(",")'`.quiet().nothrow();
    if (jjResult.exitCode === 0) {
      const first = jjResult.stdout.toString().trim().split(",")[0];
      return first || "@";
    }
  } catch {}

  // Fall back to git
  try {
    const result = await $`git rev-parse --abbrev-ref HEAD`.quiet().nothrow();
    if (result.exitCode === 0) {
      const branch = result.stdout.toString().trim();
      return branch && branch !== "HEAD" ? branch : undefined;
    }
  } catch {}
  return undefined;
}

export async function getRepoInfo(): Promise<RepoInfo | null> {
  let branch: string | undefined;

  // Try jj remote URL first
  try {
    const jjRoot = await $`jj root`.quiet().nothrow();
    if (jjRoot.exitCode === 0) {
      const remoteResult = await $`jj git remote list`.quiet().nothrow();
      if (remoteResult.exitCode === 0) {
        for (const line of remoteResult.stdout.toString().trim().split("\n")) {
          const parts = line.split(/\s+/);
          if (parts[0] === "origin" && parts[1]) {
            const orgRepo = parseRemoteUrl(parts[1]);
            if (orgRepo) {
              branch = await getCurrentBranchOrBookmark();
              return { display: orgRepo, branch };
            }
          }
        }
      }
      // jj repo but no origin remote — use root dir name
      const repoName = getDirName(jjRoot.stdout.toString());
      if (repoName) {
        branch = await getCurrentBranchOrBookmark();
        return { display: repoName, branch };
      }
    }
  } catch {}

  // Try git remote URL
  try {
    const result = await $`git remote get-url origin`.quiet().nothrow();
    if (result.exitCode === 0) {
      const orgRepo = parseRemoteUrl(result.stdout.toString().trim());
      if (orgRepo) {
        branch = await getCurrentBranchOrBookmark();
        return { display: orgRepo, branch };
      }
    }
  } catch {}

  // Fallback: git repo root name
  try {
    const result = await $`git rev-parse --show-toplevel`.quiet().nothrow();
    if (result.exitCode === 0) {
      const repoName = getDirName(result.stdout.toString());
      if (repoName) {
        branch = await getCurrentBranchOrBookmark();
        return { display: repoName, branch };
      }
    }
  } catch {}

  // Final fallback: current directory
  try {
    const dirName = getDirName(process.cwd());
    if (dirName) {
      return { display: dirName };
    }
  } catch {}

  return null;
}
