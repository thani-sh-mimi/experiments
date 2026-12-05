// Fetches issues from the GitHub API at build time. Shape B.
const REPO = 'aivara-se/.website';

export async function load({ fetch }: { fetch: typeof globalThis.fetch }) {
  const res = await fetch(`https://api.github.com/repos/${REPO}/issues?state=all&per_page=100`);
  const issues = res.ok ? await res.json() : [];
  const entries = (issues as any[])
    .filter((i) => !i.pull_request)
    .map((i) => ({
      title: i.title as string,
      date: (i.created_at as string).slice(0, 10),
      body: (i.body ?? '') as string
    }));
  return { entries, status: res.status };
}
