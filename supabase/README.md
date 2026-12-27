# supabase/ — DB の migration、ローカルの環境、本番への適用の手順

この README は、人間が行う手順を含む。**本番の Supabase を書き換えるのは人間だけ**(エージェントと CI は本番に接続しない)。メールアドレス・ユーザー ID・キーを、この README・SQL・チャットに書かない。

## 中身

| 場所 | 役割 |
|---|---|
| `config.toml` | ローカルの環境の設定。本番にそろえる値: 新しいテーブルを明示の GRANT なしでは公開しない(`auto_expose_new_tables = false`)、新規登録オフ(`[auth] enable_signup = false`)、メールの確認オフ、Postgres 17 |
| `migrations/` | 本番とローカルに当てる SQL。名前の順に1つずつ当てる |
| `tests/` | DB のテスト(pgTAP)。`npm run db:test` |
| `ops/production-check.sql` | 本番の状態を確かめる SQL(件数・真偽・版だけを出す) |
| `ops/link-household.sql` | 2人を1つの世帯に結びつける型紙 |
| `ops/rollback/` | migration ごとの取り消しの SQL(同じ名前) |
| `seed.sql` | 空。家族の情報・テストの利用者を書かない |

## ローカルの環境

前提: Docker(Docker Desktop など)が動いていて、WSL・シェルから `docker` を使える。

```bash
cd app
npm run db:start      # Postgres・Auth・PostgREST・Realtime・API の入口を起動(初回はイメージの取得で数分かかる)
npm run db:test       # DB のテスト + supabase db advisors
npm run e2e           # db reset → build → playwright
npm run db:stop       # 止める(データは消える)
```

`config.toml` の `[auth.rate_limit] sign_in_sign_ups` は、E2E が何度もログインするため、ローカルだけ既定の30から200に上げてある(本番の設定ではない)。

## migration の決まり

1. テーブルを作ったら、同じファイルの中で: `alter table … enable row level security`、`revoke all on table … from public, anon, authenticated`、要る権限だけを `grant … to authenticated`、操作ごとのポリシー(`to authenticated` を必ず書く)
2. `anon` には何も GRANT しない
3. 関数は `public` に置かない(`private` に置く)。`revoke … from public, anon, authenticated` してから `grant execute … to authenticated`。`security definer` の関数は `set search_path = ''`
4. `alter default privileges` は使わない。シーケンスを作らない(主キーは UUID)
5. 本番に当てたあとの migration のファイルは書き換えない。直すときは新しい migration を足す
6. ファイルの中に、メール・ユーザー ID・名前を書かない。`begin;`・`commit;` を書かない
7. migration ごとに `ops/rollback/` に同じ名前の取り消しを置き、`ops/production-check.sql` に確かめる行を足す。`npm run db:types` で型を作り直す
8. 新しいテーブルは、`tests/grant_guard.test.sql` の一覧(`authenticated` の権限)に足すまでテストが通らない。業務テーブルの手本は `tests/policy_template.test.sql`

守りの検査: `npm test`(`tests/guardrails/migrations.test.ts`。Docker なしで動く補助の網)、`npm run db:test`(本物のカタログを見る。CI の `db` ジョブでも動く)。

## 人間の手順

### H3. GitHub の Variables(公開される値。秘密ではない)

次の値は、Supabase の管理画面の Project Settings(API)にある「Project URL」と「Publishable key」(無ければ `anon` の公開用キー)。**`service_role` と `secret` のキーは入れない。**

| どこに | 名前 |
|---|---|
| `a2cN/motchiri-family`(app)の Settings → Secrets and variables → Actions → **Variables** | `SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY` |
| docs 側の private リポジトリの同じ場所(休止対策のワークフロー用) | 同じ2つ |

### H4. 本番に migration を当てる

1. Supabase の管理画面 → SQL Editor → 新しいクエリ
2. `migrations/` の、まだ当てていないファイルを、名前の順に1つずつ、中身をそのまま貼って実行する
3. `ops/production-check.sql` を貼って実行し、出た表をそのままチャットに貼る(ID・メールは出ない。`ok` が `false` の行があれば、そのまま伝える)
4. 画面で確かめる: Authentication の設定で新規登録がオフ、2人のアカウントが Confirmed、Data API が有効で `public` が公開されている

途中でエラーが出たら、`production-check.sql` で状態を見て、半分だけ当たっていれば `ops/rollback/` の同じ名前の SQL を実行してから(`if exists` で書いてあるので、何もなくても失敗しない)当て直す。

**`production-check.sql` の読み方**(migration を全部当てたあと。世帯の数だけ、結びつけ(H5)の前とあとで変わる)

| 行 | 期待 |
|---|---|
| Postgres の主版が 17 | `ok = true`(違えば `config.toml` の `major_version` を直して再テスト) |
| household と member がある | true |
| RLS の無いテーブル 0 件 | true |
| anon が権限を持つもの 0 件 | true |
| authenticated の権限が一覧のとおり | true(一覧は SQL の中にある。テーブルを足す migration で一緒に直す) |
| ポリシーの数 | household 1 / member 1 |
| private.current_household_ids | security definer=true / anon 実行=false |
| auth.users の数と確認済み | 2 / 2(アカウントが2人で、どちらも確認済み) |
| 世帯の数・メンバーの数 | 0・0(結びつけの前)、1・2(あと) |
| 結びついていない利用者 | 2(結びつけの前)、0(あと)。`ok` はどちらも true |
| 倉庫・買い物リスト・やることと覚書の行(テーブル、ポリシー、trigger、制約、初期マスタ、買い物メモ) | すべて true |
| (参考)既定の権限・イベントトリガーの数 | 合否に使わない。ローカルの同じ問いの出力と並べて記録する |

### H5. 2人を世帯に結びつける

1. `ops/link-household.sql` を SQL Editor に貼る
2. `'<1人目のメール>'`・`'<2人目のメール>'` を、**SQL Editor の中でだけ**、2人のメールアドレスに書き換えて1回実行する(リポジトリ・チャット・文書に書かない。SQL Editor に保存しない)
3. 止まったら(世帯がすでにある / 2つのメールが同じ / 該当がちょうど2人でない)、何も作られていない。メッセージにメールは含まれない
4. `ops/production-check.sql` をもう一度実行し、表を貼る(世帯 1、メンバー 2、結びついていない利用者 0)
5. メール・ID を含む結果の画面を撮ってチャットに貼らない

### 取り消し

**家族が使い始めたあとの本番では、データを失う取り消しをせず、直しの migration を足す。**

取り消すときは、`ops/rollback/<同じ名前>.sql` を SQL Editor で、新しい migration から逆の順に実行する。失うものは migration ごとに違い、各ファイルの先頭に書いてある。倉庫(`stock_food`)と買い物リスト(`stock_shopping`)の取り消しは、入れたデータを消し、戻せない。アプリも、その migration の前の版に戻す。

`auth_household` まで取り消すと、世帯とメンバーの行を失う(H5 でいつでも作り直せる。Auth のアカウントには触れない)。業務のテーブルが `household` を参照している間は消せないので、先にそのテーブルを取り消す。取り消したあと `production-check.sql` で、テーブルが無いことを確かめる。休止対策のワークフローも同時に無効にする(`household` が無いと失敗し続ける)。

## 週次通知(LINE)の設定

前提: LINE 公式アカウントで Messaging API を利用する設定が済んでいる。値(トークン・秘密・ID)は、リポジトリ・チャットに書かない。

1. H4 の手順で `migrations/20261227100000_weekly_digest.sql` を当てる
2. 値を用意する: チャネルアクセストークン(長期。LINE Developers → チャネル → Messaging API設定)、チャネルシークレット(同 → チャネル基本設定)、`DIGEST_CRON_SECRET`(自分で作る長いランダムな文字列。`openssl rand -hex 32`)
3. Edge Functions → Secrets に登録: `LINE_CHANNEL_ACCESS_TOKEN`、`LINE_CHANNEL_SECRET`、`DIGEST_CRON_SECRET`、`APP_URL`(アプリの `…/chores/` の URL)
4. 関数を公開する: `cd app && npx supabase login && npx supabase functions deploy weekly-digest line-webhook --project-ref <ID>`(`config.toml` により JWT の検証は切れる)
5. 宛先の ID を取る: LINE Developers の Webhook URL に `https://<ID>.supabase.co/functions/v1/line-webhook` を入れて「Webhookの利用」をオンにする。2人がそれぞれ公式アカウントに何か送ると、自分の ID(`U…`)が返ってくる
6. `ops/link-line.sql` で、2人の ID をメンバーに結びつける
7. 後片付け: Webhook の利用をオフにし、`npx supabase functions delete line-webhook --project-ref <ID>`
8. 試しに送る(土曜でなくても送れる。日付は実行した日): `curl -X POST https://<ID>.supabase.co/functions/v1/weekly-digest -H "x-digest-secret: <値>"` → `{"sent":2,"failed":0,"skipped":0}`
9. `ops/schedule-digest.sql` で定期実行を登録する

同じ日に成功した宛先には、もう一度呼んでも送らない。画面の警告は「送信を試みて失敗した」ときだけ出る(定期実行そのものが動かなかったときは出ない)。

## 休止対策(docs リポジトリのワークフロー)

docs リポジトリの `.github/workflows/supabase-keepalive.yml` が、8時間ごとに、公開用キーで `anon` として `household` を読もうとし、権限(401・`42501`)で拒否されることを確かめる。拒否されなければ失敗になり、GitHub が通知のメールを送る。

- 初回: Actions の画面から「Run workflow」で1回動かし、緑になること(ログに `状態: 401 / code: 42501`)を確かめる
- **月に1回**、docs リポジトリの Actions の画面で、最後の実行の日時が新しいことを見る(ワークフローが無効になっても通知は来ない。Supabase の一時停止の警告メールが2つ目の網)
- 「拒否されたリクエスト」が Supabase の「活動」に数えられるかは**未確認**。一時停止の警告メールが来たら、方式を見直す(OD を起票)
