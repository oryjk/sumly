const DEFAULT_BASE = "/sumly/admin/";

function normalizeBasePath(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "/") return "/";
  return `/${trimmed.replace(/^\/+|\/+$/g, "")}/`;
}

export function adminBasePath(): string {
  return normalizeBasePath(import.meta.env?.BASE_URL ?? DEFAULT_BASE);
}

export type AdminRoute = { name: "users" } | { name: "user"; id: number } | { name: "data" };

export function parseAdminRoute(pathname: string, base: string = adminBasePath()): AdminRoute {
  let rest: string;
  if (base === "/") {
    rest = pathname.replace(/^\/+/, "");
  } else if (pathname === base || pathname === base.slice(0, -1)) {
    rest = "";
  } else if (pathname.startsWith(base)) {
    rest = pathname.slice(base.length);
  } else {
    rest = "";
  }
  const segments = rest.split("/").map((segment) => segment.trim()).filter(Boolean);
  if ((segments[0] === "data" || segments[0] === "macro") && segments.length === 1) {
    return { name: "data" };
  }
  if (segments[0] === "users") {
    if (segments.length === 2 && /^\d+$/.test(segments[1])) {
      const id = Number(segments[1]);
      if (Number.isSafeInteger(id) && id > 0) return { name: "user", id };
    }
    return { name: "users" };
  }
  return { name: "users" };
}

export function usersPath(base: string = adminBasePath()): string {
  return `${base}users`;
}

export function userPath(id: number | string, base: string = adminBasePath()): string {
  return `${base}users/${encodeURIComponent(String(id))}`;
}

export function dataPath(base: string = adminBasePath()): string {
  return `${base}data`;
}

export function macroPath(base: string = adminBasePath()): string {
  return `${base}macro`;
}
