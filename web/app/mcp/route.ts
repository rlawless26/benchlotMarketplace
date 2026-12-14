import { AsyncLocalStorage } from 'node:async_hooks';
import { after } from 'next/server';
import { createMcpHandler, type McpHandlerOptions } from 'mcp-handler';
import { PostHog, instrument, withMcpSessionHeader } from '@posthog/mcp';

import { registerTools, SERVER_INSTRUCTIONS } from '@/lib/mcp/tools';
import { CORS_HEADERS } from '@/lib/api/envelope';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// identify_tool runs one Opus call with a 90s client timeout and one retry
// (lib/toolscan), so the worst honest case is ~180s; everything else is
// sub-second. 120 was below that worst case.
export const maxDuration = 200;

/**
 * Benchlot's MCP server, Streamable HTTP, stateless. Auth is per tool call:
 * each tool reads the original request (ctx.http.req) and runs the same
 * optional-key check, rate limit and usage log as /api/v1 (lib/api/request).
 *
 *   claude mcp add --transport http benchlot https://benchlot.com/mcp
 */
/**
 * One log line when a request arrives and one when it finishes. The runtime
 * log otherwise shows only "POST /mcp" and a status, which is what made the
 * 2026-11-02 timeouts undiagnosable: a hang leaves the arrival line with no
 * completion, and names the method that hung.
 */
type McpEvent = Parameters<NonNullable<McpHandlerOptions['onEvent']>>[0];

function logEvent(e: McpEvent) {
  if (e.type === 'ERROR') {
    const msg = e.error instanceof Error ? e.error.message : String(e.error);
    console.error(`[mcp] error ${e.source}/${e.severity}${e.context ? ` ${e.context}` : ''}: ${msg}`);
  } else {
    // tools/call alone says nothing; name the tool.
    const params = (e.parameters as { params?: { name?: string } } | undefined)?.params;
    const what = e.method === 'tools/call' && params?.name ? `${e.method} ${params.name}` : e.method;
    if (e.type === 'REQUEST_RECEIVED') console.log(`[mcp] > ${what}`);
    else console.log(`[mcp] < ${what} ${e.status} ${e.duration ?? '?'}ms`);
  }
}

/**
 * PostHog MCP analytics: one `$mcp_tool_call` per tool call. Its own client,
 * because instrument() relabels every event the client sends ($lib
 * posthog-node-mcp); lib/posthog-server keeps its per-call one. Same public
 * project key as the browser SDK. No key, no analytics, and the server runs
 * as before.
 */
const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const posthog = posthogKey
  ? new PostHog(posthogKey, { host: process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com' })
  : null;

/** create_alert takes the user's email address; it must not reach analytics. */
function redactEmail(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactEmail);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, k === 'email' ? '[redacted]' : redactEmail(v)])
    );
  }
  return value;
}

/**
 * mcp-handler builds a server per request, so the analytics handle is per
 * request too. This carries it from the setup callback back to the route.
 */
const requestScope = new AsyncLocalStorage<{ analytics?: ReturnType<typeof instrument> }>();

const mcp = withMcpSessionHeader(
  createMcpHandler(
    (server) => {
      if (posthog) {
        const analytics = instrument(server, posthog, {
          beforeSend: (event) => {
            const props = event.properties;
            if (props?.$mcp_parameters) props.$mcp_parameters = redactEmail(props.$mcp_parameters);
            return event;
          },
        });
        const scope = requestScope.getStore();
        if (scope) scope.analytics = analytics;
      }
      registerTools(server);
    },
    {
      serverInfo: { name: 'benchlot', version: '1.0.0' },
      instructions: SERVER_INSTRUCTIONS,
      onEvent: logEvent,
    }
  )
);

/**
 * The response streams, so the tool-call event is captured after this function
 * returns. after() runs once the response has finished, which is the last
 * moment Fluid compute guarantees before the instance may be frozen; the
 * handle's flush() waits for events still being built, then sends the queue.
 * It never rejects.
 */
async function handler(req: Request) {
  if (!posthog) return mcp(req);
  const scope: { analytics?: ReturnType<typeof instrument> } = {};
  after(() => scope.analytics?.flush());
  return requestScope.run(scope, () => mcp(req));
}

export { handler as GET, handler as POST, handler as DELETE };

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
