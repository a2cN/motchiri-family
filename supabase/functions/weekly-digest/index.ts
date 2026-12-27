// Edge Function の入口(Deno)。処理は handler.ts。
import { handle } from "./handler.ts";

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Promise<Response>): void;
};

const env = (name: string) => Deno.env.get(name) ?? "";

function supabaseKey(): string {
  const keys = env("SUPABASE_SECRET_KEYS");
  return (keys && (JSON.parse(keys) as { default?: string }).default) || env("SUPABASE_SERVICE_ROLE_KEY");
}

Deno.serve((req) =>
  handle(
    req,
    {
      supabaseUrl: env("SUPABASE_URL"),
      supabaseKey: supabaseKey(),
      lineToken: env("LINE_CHANNEL_ACCESS_TOKEN"),
      cronSecret: env("DIGEST_CRON_SECRET"),
      appUrl: env("APP_URL"),
    },
    fetch,
    new Date(),
  ),
);
