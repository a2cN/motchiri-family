// Edge Function の入口(Deno)。処理は handler.ts。
import { handle } from "./handler.ts";

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Promise<Response>): void;
};

Deno.serve((req) =>
  handle(
    req,
    { channelSecret: Deno.env.get("LINE_CHANNEL_SECRET") ?? "", lineToken: Deno.env.get("LINE_CHANNEL_ACCESS_TOKEN") ?? "" },
    fetch,
  ),
);
