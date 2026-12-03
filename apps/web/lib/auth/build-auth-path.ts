import type { Route } from 'next';

export function buildAuthPath(pathname: string, redirect?: string): Route {
  if (!redirect) {
    return pathname as Route;
  }

  const searchParams = new URLSearchParams({ redirect });
  return `${pathname}?${searchParams.toString()}` as Route;
}
