import {
  buildGeminiImageRequestBody,
  extractGeneratedImage,
  GEMINI_INTERACTIONS_API_REVISION,
  GEMINI_INTERACTIONS_ENDPOINT,
} from '../lib/line-bot-worker';
import { EMPTY_CONVERSATION_MEMORY } from '../lib/types';

test('uses the v1beta Interactions API endpoint and pinned Api-Revision', () => {
  expect(GEMINI_INTERACTIONS_ENDPOINT).toBe(
    'https://generativelanguage.googleapis.com/v1beta/interactions'
  );
  expect(GEMINI_INTERACTIONS_API_REVISION).toBe('2026-05-20');
});

test('buildGeminiImageRequestBody configures nano-banana-3 stateless 1K minimal thinking without aspect_ratio', () => {
  const body = buildGeminiImageRequestBody('海で遊ぶ犬を描いて', {
    userMemory: {
      ...EMPTY_CONVERSATION_MEMORY,
      recent_summary: '昨日キャンプの話をした。',
    },
  });

  expect(body.model).toBe('gemini-nano-banana-3');
  expect(body.store).toBe(false);
  expect(body.generation_config).toEqual({
    thinking_level: 'minimal',
  });
  expect(body.response_format).toEqual({
    type: 'image',
    image_size: '1K',
  });
  expect(body.response_format).not.toHaveProperty('aspect_ratio');
  expect(body.input).toContain('海で遊ぶ犬を描いて');
  expect(body.input).toContain('昨日キャンプの話をした。');
});

test('extractGeneratedImage skips thought steps and extracts image from model_output step', () => {
  const image = extractGeneratedImage({
    steps: [
      {
        type: 'thought',
        content: [
          {
            type: 'image',
            data: 'dGhvdWdodC1pbWFnZQ==',
            mime_type: 'image/png',
          },
        ],
      },
      {
        type: 'model_output',
        content: [
          {
            type: 'text',
            data: 'ignored',
          },
          {
            type: 'image',
            data: 'ZmluYWwtaW1hZ2U=',
            mime_type: 'image/jpeg',
          },
        ],
      },
    ],
  });

  expect(image).toEqual({
    data: 'ZmluYWwtaW1hZ2U=',
    mimeType: 'image/jpeg',
  });
});

test('extractGeneratedImage falls back to image/png when mime_type is omitted', () => {
  const image = extractGeneratedImage({
    steps: [
      {
        type: 'model_output',
        content: [
          {
            type: 'image',
            data: 'cG5nLWRhdGE=',
          },
        ],
      },
    ],
  });

  expect(image).toEqual({
    data: 'cG5nLWRhdGE=',
    mimeType: 'image/png',
  });
});

test('extractGeneratedImage throws when no image block exists in model_output steps', () => {
  expect(() => extractGeneratedImage({ steps: [] })).toThrow(
    '画像生成に失敗しました'
  );
  expect(() =>
    extractGeneratedImage({
      steps: [
        {
          type: 'thought',
          content: [{ type: 'image', data: 'dGhvdWdodC1vbmx5' }],
        },
        {
          type: 'model_output',
          content: [{ type: 'text' }],
        },
      ],
    })
  ).toThrow('画像生成に失敗しました');
});
