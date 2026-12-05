import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { defineConfig, type Plugin, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";

interface LocalSessionRecord {
  sessionId: string;
  visitorId: string;
  startedAt: number;
  lastSeenAt: number;
  pagePath: string;
  browser: string;
  browserVersion: string;
  operatingSystem: string;
  deviceType: string;
  screenResolution: string;
  timezone: string;
}

function hasLocalSupabaseEnv(): boolean {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY) {
    return true;
  }
  const envPath = join(process.cwd(), ".env.local");
  if (!existsSync(envPath)) return false;
  const content = readFileSync(envPath, "utf8");
  const hasUrl = /^(SUPABASE_URL|VITE_SUPABASE_URL)=.+$/m.test(content);
  const hasKey = /^SUPABASE_SECRET_KEY=.+$/m.test(content);
  return hasUrl && hasKey;
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>);
      } catch {
        resolve({});
      }
    });
    req.on("error", () => resolve({}));
  });
}

function formatKolkata(ms: number): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(new Date(ms));
}

function relativeTime(ms: number, now: number): string {
  const diff = Math.max(0, Math.floor((now - ms) / 1000));
  if (diff < 10) return "just now";
  if (diff < 60) return `${diff}s ago`;
  return `${Math.floor(diff / 60)}m ago`;
}

function sendJson(res: ServerResponse, status: number, data: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  res.end(JSON.stringify(data));
}

function createLocalFallbackMiddleware() {
  const bootTime = Date.now();
  const sessions = new Map<string, LocalSessionRecord>();
  const pageViews: Array<{ path: string; ts: number }> = [];
  const resumeDownloads: Array<{ fileName: string; ts: number }> = [];
  const ACTIVE_WINDOW_MS = 60_000;

  return async (
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void
  ) => {
    const rawUrl = req.url || "";
    const url = new URL(rawUrl, "http://localhost");
    if (!url.pathname.startsWith("/api/")) {
      next();
      return;
    }

    const now = Date.now();

    if (req.method === "OPTIONS") {
      res.statusCode = 204;
      res.end();
      return;
    }

    if (url.pathname === "/api/health") {
      sendJson(res, 200, { ok: true, mode: "local-dev" });
      return;
    }

    if (url.pathname === "/api/track/session" && req.method === "POST") {
      const body = await readJsonBody(req);
      const sessionId = String(body.sessionId || `local-${now}`);
      const visitorId = String(body.visitorId || `visitor-${now}`);
      const existing = sessions.get(sessionId);
      const record: LocalSessionRecord = {
        sessionId,
        visitorId,
        startedAt: existing?.startedAt ?? now,
        lastSeenAt: now,
        pagePath: String(body.pagePath || "/"),
        browser: String(body.browser || "Chrome"),
        browserVersion: String(body.browserVersion || "Latest"),
        operatingSystem: String(body.operatingSystem || "macOS"),
        deviceType: String(body.deviceType || "Desktop"),
        screenResolution: String(body.screenResolution || "1440x900"),
        timezone: String(body.timezone || "Asia/Kolkata"),
      };
      sessions.set(sessionId, record);
      if (!existing) {
        pageViews.push({ path: record.pagePath, ts: now });
      }
      sendJson(res, 200, { success: true, reused: Boolean(existing) });
      return;
    }

    if (url.pathname === "/api/track/heartbeat" && req.method === "POST") {
      const body = await readJsonBody(req);
      const sessionId = String(body.sessionId || "");
      const existing = sessions.get(sessionId);
      if (!existing) {
        sendJson(res, 200, { success: true, active: false });
        return;
      }
      existing.lastSeenAt = now;
      sendJson(res, 200, { success: true, active: true });
      return;
    }

    if (url.pathname === "/api/track/pageview" && req.method === "POST") {
      const body = await readJsonBody(req);
      const sessionId = String(body.sessionId || "");
      const existing = sessions.get(sessionId);
      if (existing) {
        existing.lastSeenAt = now;
        existing.pagePath = String(body.pagePath || "/");
      }
      pageViews.push({ path: String(body.pagePath || "/"), ts: now });
      sendJson(res, 200, { success: true });
      return;
    }

    if (url.pathname === "/api/track/resume" && req.method === "POST") {
      const body = await readJsonBody(req);
      resumeDownloads.push({
        fileName: String(body.fileName || "Rohit_iOS_Flutter_Developer_Resume.pdf"),
        ts: now,
      });
      sendJson(res, 200, { success: true });
      return;
    }

    if (url.pathname === "/api/analytics/live" && req.method === "GET") {
      const all = Array.from(sessions.values()).sort(
        (a, b) => b.lastSeenAt - a.lastSeenAt
      );
      const liveSessions = all.filter((s) => now - s.lastSeenAt <= ACTIVE_WINDOW_MS);
      const uniqueVisitors = new Set(all.map((s) => s.visitorId));
      const mapped = all.map((s, idx) => {
        const isLive = now - s.lastSeenAt <= ACTIVE_WINDOW_MS;
        return {
          sessionKey: s.sessionId.slice(0, 12) || `sess-${idx + 1}`,
          label: `${s.deviceType} · ${s.browser}`,
          isLive,
          deviceType: s.deviceType,
          operatingSystem: s.operatingSystem,
          browser: s.browser,
          browserVersion: s.browserVersion,
          country: "India",
          region: "Local Dev",
          city: "Localhost",
          postalCode: "—",
          locationLabel: "Local Dev Session",
          screenResolution: s.screenResolution,
          timezone: s.timezone,
          startedAt: new Date(s.startedAt).toISOString(),
          lastSeenAt: new Date(s.lastSeenAt).toISOString(),
          startedAtLabel: formatKolkata(s.startedAt),
          lastSeenAtLabel: formatKolkata(s.lastSeenAt),
          lastSeenRelative: relativeTime(s.lastSeenAt, now),
        };
      });

      const activeWatchers = liveSessions.length;
      sendJson(res, 200, {
        success: true,
        timezone: "Asia/Kolkata",
        updatedAt: new Date(now).toISOString(),
        updatedAtLabel: formatKolkata(now),
        trackingStartedLabel: formatKolkata(bootTime),
        overview: {
          totalVisitors: Math.max(uniqueVisitors.size, all.length),
          uniqueDevices: Math.max(uniqueVisitors.size, all.length),
          activeWatchers,
        },
        watchingLabel:
          activeWatchers === 1
            ? "1 visitor actively viewing portfolio"
            : `${activeWatchers} visitors actively viewing portfolio`,
        sessions: mapped,
      });
      return;
    }

    if (url.pathname === "/api/analytics/public" && req.method === "GET") {
      const range = url.searchParams.get("range") || "7d";
      const all = Array.from(sessions.values());
      const activeVisitors = all.filter((s) => now - s.lastSeenAt <= ACTIVE_WINDOW_MS).length;
      const uniqueVisitors = new Set(all.map((s) => s.visitorId)).size;

      const countBy = (picker: (s: LocalSessionRecord) => string) => {
        const counts = new Map<string, number>();
        for (const s of all) {
          const key = picker(s) || "Unknown";
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
        return Array.from(counts.entries()).map(([label, count]) => ({ label, count }));
      };

      const pageCounts = new Map<string, number>();
      for (const pv of pageViews) {
        pageCounts.set(pv.path, (pageCounts.get(pv.path) ?? 0) + 1);
      }
      const resumeCounts = new Map<string, number>();
      for (const r of resumeDownloads) {
        resumeCounts.set(r.fileName, (resumeCounts.get(r.fileName) ?? 0) + 1);
      }

      const isoBucket = new Date(now).toISOString().slice(0, 13);
      sendJson(res, 200, {
        success: true,
        range,
        timezone: "Asia/Kolkata",
        updatedAt: new Date(now).toISOString(),
        updatedAtLabel: formatKolkata(now),
        overview: {
          totalVisitors: all.length,
          uniqueVisitors,
          activeVisitors,
          totalSessions: all.length,
          totalPageViews: pageViews.length,
          resumeDownloads: resumeDownloads.length,
        },
        live: {
          activeVisitors,
          visitorsOverTime: [{ t: isoBucket, count: all.length }],
          pageViewsOverTime: [{ t: isoBucket, count: pageViews.length }],
        },
        demographics: {
          countries: all.length ? [{ label: "India (Local)", count: all.length }] : [],
          cities: all.length ? [{ label: "Localhost", count: all.length }] : [],
          browsers: countBy((s) => s.browser),
          operatingSystems: countBy((s) => s.operatingSystem),
          deviceTypes: countBy((s) => s.deviceType),
          screenResolutions: countBy((s) => s.screenResolution),
        },
        pages: {
          totalViews: pageViews.length,
          top: Array.from(pageCounts.entries()).map(([path, views]) => ({ path, views })),
        },
        resume: {
          totalSuccessful: resumeDownloads.length,
          byFilename: Array.from(resumeCounts.entries()).map(([label, count]) => ({
            label,
            count,
          })),
          overTime: resumeDownloads.length
            ? [{ t: isoBucket, count: resumeDownloads.length }]
            : [],
        },
      });
      return;
    }

    sendJson(res, 404, { success: false, message: "API route not found" });
  };
}

function devApiPlugin(): Plugin {
  return {
    name: "portfolio-dev-api",
    apply: "serve",
    configureServer(server: ViteDevServer) {
      const localFallback = createLocalFallbackMiddleware();

      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url || "";
        const url = new URL(rawUrl, "http://localhost");
        if (!url.pathname.startsWith("/api/")) {
          next();
          return;
        }

        if (!hasLocalSupabaseEnv()) {
          await localFallback(req, res, next);
          return;
        }

        const moduleRelPath = `/api${url.pathname.slice(4)}.ts`;
        const diskPath = join(process.cwd(), moduleRelPath.slice(1));
        if (!existsSync(diskPath)) {
          sendJson(res, 404, { success: false, message: "API route not found" });
          return;
        }

        try {
          const mod = await server.ssrLoadModule(moduleRelPath);
          const handler = mod.default;
          if (typeof handler !== "function") {
            sendJson(res, 500, { success: false, message: "Invalid API handler" });
            return;
          }

          const body =
            req.method === "POST" || req.method === "PUT" || req.method === "PATCH"
              ? await readJsonBody(req)
              : undefined;
          const query = Object.fromEntries(url.searchParams.entries());
          const vercelReq = Object.assign(req, { query, body });

          const vercelRes = Object.assign(res, {
            status(code: number) {
              res.statusCode = code;
              return vercelRes;
            },
            json(payload: unknown) {
              if (!res.headersSent) {
                res.setHeader("Content-Type", "application/json; charset=utf-8");
              }
              res.end(JSON.stringify(payload));
              return vercelRes;
            },
            send(payload: unknown) {
              if (typeof payload === "object" && payload !== null) {
                return vercelRes.json(payload);
              }
              res.end(String(payload ?? ""));
              return vercelRes;
            },
          });

          await handler(vercelReq, vercelRes);
        } catch (error) {
          console.error("[dev-api] handler error:", error);
          if (!res.headersSent) {
            sendJson(res, 500, {
              success: false,
              message: error instanceof Error ? error.message : "Local API error",
            });
          }
        }
      });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), devApiPlugin()],
});
