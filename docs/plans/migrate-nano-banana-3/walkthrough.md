# Walkthrough: `gemini-nano-banana-3` + Interactions API 移行

## 実施内容

1. **Worktree の作成**
   - `origin/main`（`77c7639`）から `agent-worktrees/migrate-nano-banana-3`（ブランチ: `feat/migrate-nano-banana-3`）を作成して作業しました。
2. **モデル設定・パラメータの更新（`lib/prompts.ts`）**
   - `CREATE_IMAGE_MODEL` を `'gemini-3.1-flash-lite-image'` から `'gemini-nano-banana-3'` へ更新しました。
   - `IMAGE_SIZE` は `'1K'` を維持し、`IMAGE_THINKING_LEVEL = 'minimal'` を追加しました。
3. **Interactions API（REST）への移行（`lib/line-bot-worker.ts`）**
   - SDK を追加せず `fetch` のまま `https://generativelanguage.googleapis.com/v1beta/interactions`（`Api-Revision: 2026-05-20`）を呼び出す形に切り替えました。
   - `buildGeminiImageRequestBody` を切り出し、`store: false`、`generation_config: { thinking_level: 'minimal' }`、`response_format: { type: 'image', image_size: '1K' }`（`aspect_ratio` は省略）を組み立てるようにしました。
   - `extractGeneratedImage` を切り出し、`steps` 内の `thought` 等をスキップして `model_output` ステップの `image` ブロックのみを抽出し、`image/jpeg` / `image/webp` / `image/png` に応じた拡張子で S3 へ保存するようにしました。
4. **単体テストの追加（`test/gemini-image.test.ts`）**
   - エンドポイント・`Api-Revision` 定数、リクエストボディ構造（`aspect_ratio` を含まないこと等）、`thought` ステップのスキップ、`mime_type` フォールバック、画像不在時のエラー送出を検証する 5 ケースを追加しました。
5. **スキル・設計ドキュメントの更新**
   - `.agents/skills/gemini-image-model-check/SKILL.md` を Interactions API と最新世代優先の判断基準に合わせて更新しました。
   - `docs/plans/migrate-nano-banana-3/implementation_plan.md` および本ウォークスルーを作成しました。

## 検証結果（DevContainer 内）

- `devcontainer up --workspace-folder agent-worktrees/migrate-nano-banana-3` でコンテナを起動し、以下を実行しました：
  - `npm ci`: 成功（326 packages added）
  - `npm test`（`tsc && jest`）: **5 test suites / 16 tests すべて PASS**（`test/gemini-image.test.js` を含む）
  - `npx cdk synth`（ダミー環境変数設定）: 成功（CloudFormation テンプレート生成を確認）
- 検証完了後、検証に使用した DevContainer コンテナおよびビルドイメージを削除しました。

## 実 API 疎通確認（ローカル・LINE 本番）

### ローカルでの実 API 疎通確認コマンド

`npm run build` 後、リポジトリルート（または作業中の worktree）から `GEMINI_API_KEY` のみを環境変数に設定して実行することで、AWS 認証情報なしで `buildGeminiImageRequestBody` / `extractGeneratedImage` をそのまま通した画像生成を確認できます。

```bash
export GEMINI_API_KEY="ここにAPIキー"

node -e '
const fs = require("fs");
const w = require("./lib/line-bot-worker");

(async () => {
  const body = w.buildGeminiImageRequestBody("海で遊ぶかわいい犬の絵を描いて", {});
  const res = await fetch(w.GEMINI_INTERACTIONS_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": process.env.GEMINI_API_KEY,
      "Api-Revision": w.GEMINI_INTERACTIONS_API_REVISION,
    },
    body: JSON.stringify(body),
  });

  const text = await res.text();
  if (!res.ok) {
    console.error("HTTP Error:", res.status, text);
    process.exit(1);
  }

  const json = JSON.parse(text);
  try {
    const { data, mimeType } = w.extractGeneratedImage(json);
    const ext = mimeType === "image/jpeg" ? "jpg" : mimeType === "image/webp" ? "webp" : "png";
    const out = `/tmp/nano-banana-3-test.${ext}`;
    fs.writeFileSync(out, Buffer.from(data, "base64"));
    console.log("OK:", { out, mimeType, bytes: Buffer.from(data, "base64").length });
  } catch (e) {
    console.error("Extract Error:", e.message);
    console.error(
      "Response keys:",
      Object.keys(json),
      "steps:",
      JSON.stringify(
        json.steps?.map((s) => ({
          ...s,
          content: s.content?.map((c) => ({
            ...c,
            data: c.data ? `<${c.data.length} chars>` : undefined,
          })),
        })),
        null,
        2
      )
    );
    process.exit(1);
  }
})();
'
```

### 確認結果

- **ローカル実 API 疎通確認**: `image/jpeg`（836,427 bytes）が `/tmp/nano-banana-3-test.jpg` に生成され、文字・吹き出しなしの自然な描写が目視でも確認できました。
- **LINE Bot 本番確認**: マージ・デプロイ後、同一プロンプト（`海で遊ぶかわいい犬の絵を描いて`）で LINE 上から正常に画像が返却されることを確認済みです。
