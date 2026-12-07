/** Preserve errors, streaming bodies and version headers, including bodyless 204 responses. */
export function editorialProxyResponse(response: Response): Response {
  const headers = new Headers();
  for (const name of ["content-type", "X-Editorial-Revision", "X-Editorial-Proposal-Version"]) {
    const value = response.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  headers.set("cache-control", "private, no-store");
  return new Response([204, 205, 304].includes(response.status) ? null : response.body, { status: response.status, headers });
}

export function protectAuthenticatedMedia(headers: Headers, authenticated: boolean, status: number) {
  if (authenticated || status >= 400) {
    headers.set("cache-control", "private, no-store, max-age=0");
    headers.set("cdn-cache-control", "no-store");
    headers.set("vercel-cdn-cache-control", "no-store");
    headers.delete("expires");
    headers.delete("surrogate-control");
  }
  const vary = headers.get("vary");
  if (vary !== "*") headers.set("vary", [...new Set([...(vary?.split(",").map((v) => v.trim()) ?? []), "Cookie", "Authorization"])].join(", "));
}
