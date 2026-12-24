import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

// ローカルの Supabase に SQL を流す小さな部品(E2E の準備と後片付け用)。ローカル(--local)以外には流さない。
const root = path.resolve(__dirname, "..");
const supabaseBin = path.join(root, "node_modules", ".bin", "supabase");

export function cli(args: string[]) {
  return execFileSync(supabaseBin, args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
}

export function parseJson(text: string) {
  return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
}

const DB_CONTAINER = `supabase_db_${/^project_id\s*=\s*"([^"]+)"/m.exec(readFileSync(path.join(root, "supabase", "config.toml"), "utf8"))![1]}`;

/**
 * 1文を流す。ローカルの DB のコンテナの psql を直接呼ぶ(supabase の CLI は起動に1回 1.5 秒かかり、1つのテストで何度も呼ぶと遅い。psql は 0.1 秒)。
 * 行を返すのは select だけ(JSON で受ける)。
 */
export function sql(query: string): Record<string, unknown>[] {
  const isSelect = /^\s*select\b/i.test(query);
  const text = isSelect ? `select coalesce(json_agg(t), '[]') from (${query}) as t` : query;
  const out = execFileSync("docker", ["exec", "-i", DB_CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt", "-f", "-"], {
    encoding: "utf8",
    input: text,
  });
  return isSelect ? JSON.parse(out) : [];
}
