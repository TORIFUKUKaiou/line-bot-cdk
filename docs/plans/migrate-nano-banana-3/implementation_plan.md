# `gemini-nano-banana-3` + Interactions API 移行計画

## Goal Description

LINE Bot「くま画伯」の画像生成モデルを現行の `gemini-3.1-flash-lite-image`（Nano Banana 2 Lite）から最新世代の **`gemini-nano-banana-3`（Nano Banana 3）** へ移行し、あわせて呼び出し方式を `generateContent` から推奨の **Interactions API（`POST /v1beta/interactions`）** へ切り替えます。

家庭内利用の LINE Bot として、既存のシンプルさ・`replyToken` 期限内での高速応答・低コストのバランスを維持します。

---

## モデル・料金比較（2026-12-11 時点 `ai.google.dev` 調査）

| モデル ID | 位置づけ | テキスト入力 (/1M) | 思考/テキスト出力 (/1M) | 画像出力 (/1M) | 1K 画像 1 枚目安 (1,120 tokens) |
| --- | --- | --- | --- | --- | --- |
| **`gemini-nano-banana-3`** | Nano Banana 3（最新・Lite なし） | $1.50 | $7.50 | $30.00 | **$0.0336**（Batch $0.0168） |
| `gemini-3.1-flash-lite-image`（現行） | Nano Banana 2 Lite | $0.25 | $1.50 | $30.00 | **$0.0336**（Batch $0.0168） |
| `gemini-3.1-flash-image` | Nano Banana 2 | $0.50 | $3.00 | $60.00 | $0.067 |
| `gemini-3-pro-image` | Nano Banana Pro | $2.00 | $12.00 | $120.00 | $0.134 |

- 1K 画像出力単価は `gemini-nano-banana-3` も現行 Lite と同額の最安ライン（$0.0336 / 枚）。
- テキスト入力の差（数百トークンあたり $0.0005 未満）は誤差範囲であり、`thinking_level: "minimal"` を指定することで思考トークン課金とレイテンシを最小限に抑えられます。

---

## 設計判断

1. **SDK 非導入で Interactions API（REST）へ移行**
   - `@google/genai` SDK は導入せず、既存の `fetch` ベースを維持して `POST https://generativelanguage.googleapis.com/v1beta/interactions` へ切り替えます。
   - `Api-Revision: 2026-05-20` ヘッダを明示し、`steps` 配列ベースのレスポンススキーマを固定します。
   - 単発画像生成のため `store: false` を設定し、Google サーバー側の会話状態保持を無効化します。
2. **`thinking_level: "minimal"` の明示**
   - デフォルト（`medium`）によるレイテンシ増加と思考トークン課金を抑えるため、`generation_config.thinking_level: "minimal"` を指定します。
3. **`aspect_ratio` の省略**
   - `response_format` は `{ type: "image", image_size: "1K" }` のみとし、`aspect_ratio` は指定せずモデル側の自動選択に委ねます。
4. **`steps` からの安全な画像抽出**
   - `type === "thought"` 等の思考ステップをスキップし、`type === "model_output"` ステップ内の `type === "image"` かつ `data` を持つブロックのみを抽出します。
5. **テストとスキルの整合性**
   - リクエスト組み立て（`buildGeminiImageRequestBody`）とレスポンス抽出（`extractGeneratedImage`）を純粋関数として切り出し、`test/gemini-image.test.ts` で単体テストします。
   - `.agents/skills/gemini-image-model-check/SKILL.md` を Interactions API と最新世代優先の判断基準に合わせて更新します。

---

## Proposed Changes

- `lib/prompts.ts`: `CREATE_IMAGE_MODEL` を `'gemini-nano-banana-3'` に更新し、`IMAGE_THINKING_LEVEL = 'minimal'` を追加。
- `lib/line-bot-worker.ts`: `GEMINI_INTERACTIONS_ENDPOINT` / `GEMINI_INTERACTIONS_API_REVISION`、`buildGeminiImageRequestBody`、`extractGeneratedImage` を追加し、`generateImages` を Interactions API 対応に更新。
- `test/gemini-image.test.ts`: リクエスト生成・`thought` スキップ・フォールバック・エラーハンドリングの単体テストを追加。
- `.agents/skills/gemini-image-model-check/SKILL.md`: Interactions API 確認項目と判断基準を更新。
- `docs/plans/migrate-nano-banana-3/implementation_plan.md`, `walkthrough.md`: 設計経緯と検証結果を記録。

---

## Verification Plan

`AGENTS.md` に従い、worktree に対して DevContainer を起動してコンテナ内で検証する：
1. `npm ci`
2. `npm test`（`tsc` + Jest 全テスト）
3. ダミー環境変数を設定した上で `npx cdk synth`
4. 検証完了後、検証に使用したコンテナ・イメージを削除する
