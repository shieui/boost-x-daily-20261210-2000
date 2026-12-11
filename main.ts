// Boost-X daily entry program (Node 22, standard library only).
//
// The entry itself is the entrant's own posts on X: up to 4 quote posts or
// direct replies, each tied to a different one of make.fun's newest posts on
// x.com/makefunai, all from the entrant's single public X account, each
// carrying make.fun or @makefunai and the entrant's play code in its own
// words. This program does not score anything — the house reads POSTS.json
// from the repository and each post's counts from X. All this program does
// is read POSTS.json from the repository root, check that it holds a list of
// 1 to 4 distinct post addresses from one account, and write the validated
// list to the output directory, deterministically.
//
// Run it the way the grader does:
//   mkdir -p out && MAKEFUN_BOT_DIR=. MAKEFUN_OUTPUT_DIR=out node main.ts

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const botDir = process.env.MAKEFUN_BOT_DIR ?? "/bot";
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

// Accepts x.com and twitter.com addresses (with or without a www./mobile.
// prefix, and with the /i/web/status/<id> form X also shows), and captures
// the handle and the numeric post id.
const POST_ADDRESS =
  /^https:\/\/(?:www\.|mobile\.)?(?:x\.com|twitter\.com)\/(?:i\/web\/status\/([0-9]+)|([A-Za-z0-9_]+)\/status\/([0-9]+))(?:[?#].*)?$/;

function die(reason: string): never {
  console.error(`main.ts: ${reason}`);
  process.exit(1);
}

function loadPosts(): string[] {
  const postsPath = resolve(botDir, "POSTS.json");
  let text: string;
  try {
    text = readFileSync(postsPath, "utf8");
  } catch (error) {
    die(`could not read POSTS.json at ${postsPath}: ${(error as Error).message}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text!);
  } catch (error) {
    die(`POSTS.json is not valid JSON: ${(error as Error).message}`);
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    die('POSTS.json must be an object of the form {"posts": [...]}');
  }
  const posts = (parsed as Record<string, unknown>).posts;
  if (!Array.isArray(posts)) {
    die('POSTS.json must hold a "posts" array');
  }
  if (posts.length < 1 || posts.length > 4) {
    die(`POSTS.json must name 1 to 4 posts, but names ${posts.length}`);
  }
  return posts as string[];
}

function canonicalAddress(post: unknown, index: number): { handle: string; id: string } {
  if (typeof post !== "string") {
    die(`posts[${index}] is not a string: ${JSON.stringify(post)}`);
  }
  const match = POST_ADDRESS.exec(post.trim());
  if (match === null) {
    die(
      `posts[${index}] is not a post address: ${JSON.stringify(post)} ` +
        `(expected https://x.com/<handle>/status/<id>)`,
    );
  }
  // The /i/web/status/<id> form carries no handle; its handle is filled in
  // by the caller from the first post that does carry one.
  if (match[1] !== undefined) {
    return { handle: "", id: match[1] };
  }
  return { handle: match[2].toLowerCase(), id: match[3] };
}

function main(): void {
  const posts = loadPosts();

  // First pass: parse every address and learn the single account from the
  // posts that carry a handle, so a handle-less /i/web/status/<id> address
  // anywhere in the list still resolves to that account.
  const parsed = posts.map((post, index) => canonicalAddress(post, index));
  const account = parsed.find((entry) => entry.handle !== "")?.handle ?? null;
  if (account === null) {
    die("at least one post must carry its account handle (https://x.com/<handle>/status/<id>)");
  }

  const seenIds = new Set<string>();
  const resolved: string[] = [];

  parsed.forEach(({ handle, id }, index) => {
    if (handle !== "" && account !== null && handle !== account) {
      die(
        `posts must all come from one X account: posts[${index}] is from @${handle}, ` +
          `but the other posts are from @${account}`,
      );
    }
    if (seenIds.has(id)) {
      die(`posts[${index}] names a post already named earlier in the list: ${posts[index]}`);
    }
    seenIds.add(id);
    resolved.push(`https://x.com/${account}/status/${id}`);
  });

  mkdirSync(outDir, { recursive: true });
  const outPath = join(outDir, "posts.json");
  const payload = `${JSON.stringify({ posts: resolved }, null, 2)}\n`;
  try {
    writeFileSync(outPath, payload, "utf8");
  } catch (error) {
    die(`could not write ${outPath}: ${(error as Error).message}`);
  }

  // Confirm the bytes on disk are exactly the bytes we meant to write.
  const onDisk = readFileSync(outPath, "utf8");
  if (onDisk !== payload) {
    die(`bytes read back from ${outPath} differ from what was written`);
  }

  console.log(`main.ts: validated ${resolved.length} post(s) and wrote ${outPath}`);
}

main();
