import { getPosts, type BlogPost } from './wordpress';

// Astro's local preview renders on every request. Reuse remote content between
// refreshes, and never let an unavailable service block the page indefinitely.
interface HomepageRemoteData {
  posts: BlogPost[];
  githubContributionHtml: string;
}

let cached: Promise<HomepageRemoteData> | undefined;
let cachedPostsCount = 0;
let refreshedAt = 0;

async function load(): Promise<HomepageRemoteData> {
  const year = new Date().getUTCFullYear();
  const [posts, githubContributionHtml] = await Promise.all([
    getPosts(25, AbortSignal.timeout(6000)),
    fetch(`https://github.com/users/kat3samsin/contributions?from=${year}-01-01&to=${year}-12-31`, {
      signal: AbortSignal.timeout(2500),
    }).then(response => response.ok ? response.text() : '').catch(() => ''),
  ]);
  cachedPostsCount = posts.length;
  return { posts, githubContributionHtml };
}

export function getHomepageData() {
  const stale = Date.now() - refreshedAt > (cachedPostsCount > 0 ? 5 * 60 * 1000 : 15 * 1000);
  if (!cached || stale) {
    cached = load();
    refreshedAt = Date.now();
  }
  return cached;
}
