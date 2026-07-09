/**
 * GitHub blob URL base for linking TODO rows (and other file references) to
 * source at the scanned commit. Built from GITHUB_REPOSITORY/GITHUB_SHA (and
 * GITHUB_SERVER_URL for GHES); undefined outside GitHub Actions, in which
 * case the site renders plain text instead of links.
 */
export function blobUrlBase(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const repository = env.GITHUB_REPOSITORY;
  const sha = env.GITHUB_SHA;
  if (!repository || !sha) return undefined;
  const server = env.GITHUB_SERVER_URL || "https://github.com";
  return `${server}/${repository}/blob/${sha}/`;
}
