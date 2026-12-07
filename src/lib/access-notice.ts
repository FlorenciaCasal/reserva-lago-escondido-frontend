export function dismissRestrictedAccess(pathname: string, search: string): string {
  const params = new URLSearchParams(search);
  const retained = new URLSearchParams();
  for (const [key, value] of params) {
    if (key !== "acceso" || value !== "restringido") retained.append(key, value);
  }
  const query = retained.toString();
  return query ? `${pathname}?${query}` : pathname;
}
