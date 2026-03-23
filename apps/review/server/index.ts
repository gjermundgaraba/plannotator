/**
 * Code Review Ephemeral Server
 *
 * Spawned to serve the code review UI for git diffs.
 * Supports both local and remote sessions.
 *
 * Usage:
 *   bun apps/review/server/index.ts           # Unstaged changes (git diff)
 *   bun apps/review/server/index.ts --staged  # Staged changes
 *   bun apps/review/server/index.ts main      # Diff against ref
 *   bun apps/review/server/index.ts HEAD~5..HEAD  # Commit range
 *
 * Environment variables:
 *   PLANNOTATOR_REMOTE - Set to "1" or "true" for remote mode
 *   PLANNOTATOR_PORT   - Fixed port to use (default: random locally, 19432 for remote)
 */

import { $ } from "bun";
import {
  startReviewServer,
  handleReviewServerReady,
} from "@plannotator/server/review";

// Embed the built HTML at compile time
// @ts-ignore - Bun import attribute for text
import indexHtml from "../dist/index.html" with { type: "text" };
const htmlContent = indexHtml as unknown as string;

// Parse CLI arguments
const args = process.argv.slice(2);
const isStaged = args.includes("--staged");
const gitRef = args.filter((arg) => arg !== "--staged").join(" ").trim();

// Detect VCS: try jj first, fall back to git
const isJj = (await $`jj root`.quiet().nothrow()).exitCode === 0
  && process.env.PLANNOTATOR_VCS !== "git";

// Build diff command
let diffCommand: string[];
if (isJj) {
  if (isStaged) {
    console.error("jj has no staging area. Showing working copy changes instead.");
  }
  if (gitRef) {
    diffCommand = ["jj", "diff", "--from", gitRef, "--to", "@", "--git"];
  } else {
    diffCommand = ["jj", "diff", "--git"];
  }
} else {
  if (isStaged) {
    diffCommand = ["git", "diff", "--no-ext-diff", "--staged"];
  } else if (gitRef) {
    diffCommand = ["git", "diff", "--no-ext-diff", gitRef];
  } else {
    diffCommand = ["git", "diff", "--no-ext-diff"];
  }
}

// Execute diff
let rawPatch = "";
try {
  const result = await $`${diffCommand}`.quiet();
  rawPatch = result.text();
} catch (err) {
  console.error(`Failed to get ${isJj ? "jj" : "git"} diff:`, err);
  process.exit(1);
}

// Determine display ref for UI
let displayRef: string;
if (isStaged && !isJj) {
  displayRef = "--staged";
} else if (gitRef) {
  displayRef = isJj ? `vs ${gitRef}` : gitRef;
} else {
  displayRef = isJj ? "working copy" : "working tree";
}

// Start the review server
const server = await startReviewServer({
  rawPatch,
  gitRef: displayRef,
  htmlContent,
  onReady: (url, isRemote, port) => {
    handleReviewServerReady(url, isRemote, port);
    console.error(`Code review at ${url}`);
    if (isRemote) {
      console.error(`(Remote mode - manually open the URL above)`);
    }
  },
});

// Wait for user feedback submission
const result = await server.waitForDecision();

// Give browser time to receive response and update UI
await Bun.sleep(500);

// Cleanup
server.stop();

// Output the feedback as JSON
console.log(
  JSON.stringify({
    gitRef: displayRef,
    approved: result.approved,
    feedback: result.feedback,
    annotations: result.annotations,
  }, null, 2)
);

process.exit(0);
