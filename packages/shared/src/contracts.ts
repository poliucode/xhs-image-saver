import { z } from 'zod';

export const ApiErrorCodeSchema = z.enum([
  'INVALID_URL',
  'UNSUPPORTED_HOST',
  'NOTE_NOT_FOUND',
  'NOTE_PRIVATE_OR_DELETED',
  'UPSTREAM_BLOCKED',
  'PARSE_FAILED',
  'RATE_LIMITED',
  'UNAUTHORIZED',
  'INTERNAL_ERROR',
]);

export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;

export const MediaTypeSchema = z.enum(['image', 'live_photo']);

export type MediaType = z.infer<typeof MediaTypeSchema>;

export const MediaAssetSchema = z.object({
  id: z.string().min(1),
  index: z.number().int().nonnegative(),
  type: MediaTypeSchema,
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  originalUrl: z.string().url(),
  previewUrl: z.string().url(),
  liveVideoUrl: z.string().url().optional(),
  format: z.string().min(1).optional(),
  fileName: z.string().min(1),
});

export type MediaAsset = z.infer<typeof MediaAssetSchema>;

export const NoteAuthorSchema = z.object({
  id: z.string().min(1).optional(),
  nickname: z.string().min(1),
  avatarUrl: z.string().url().optional(),
});

export type NoteAuthor = z.infer<typeof NoteAuthorSchema>;

export const NoteMetadataSchema = z.object({
  noteId: z.string().min(1),
  title: z.string(),
  description: z.string(),
  author: NoteAuthorSchema,
  publishedAt: z.string().optional(),
  sourceUrl: z.string().url(),
  assets: z.array(MediaAssetSchema).min(1),
});

export type NoteMetadata = z.infer<typeof NoteMetadataSchema>;

export const ParseRequestSchema = z.object({
  input: z.string().trim().min(1, '请输入小红书分享链接或口令').max(2048),
  includeLivePhoto: z.boolean().optional().default(true),
});

export type ParseRequest = z.infer<typeof ParseRequestSchema>;

export const ParseResponseSchema = z.object({
  success: z.literal(true),
  data: NoteMetadataSchema,
  parserStrategy: z.string().min(1),
  cached: z.boolean(),
});

export type ParseResponse = z.infer<typeof ParseResponseSchema>;

export const ApiErrorDetailSchema = z.object({
  code: ApiErrorCodeSchema,
  message: z.string().min(1),
  retryable: z.boolean(),
  details: z.record(z.string(), z.unknown()).optional(),
});

export const ApiErrorResponseSchema = z.object({
  success: z.literal(false),
  error: ApiErrorDetailSchema,
});

export type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>;

export const ShortcutDownloadModeSchema = z.enum(['proxy', 'direct']);

export type ShortcutDownloadMode = z.infer<typeof ShortcutDownloadModeSchema>;

export const ShortcutParseRequestSchema = z.object({
  input: z.string().trim().min(1, '请输入小红书分享链接或口令').max(2048),
  mode: ShortcutDownloadModeSchema.optional().default('proxy'),
  includeLivePhoto: z.boolean().optional().default(true),
});

export type ShortcutParseRequest = z.infer<typeof ShortcutParseRequestSchema>;

export const ShortcutParseResponseSchema = z.object({
  success: z.literal(true),
  noteId: z.string().min(1),
  title: z.string(),
  author: z.string(),
  count: z.number().int().nonnegative(),
  imageUrls: z.array(z.string().url()),
  directImageUrls: z.array(z.string().url()),
  liveVideoUrls: z.array(z.string().url()),
  hasLivePhoto: z.boolean(),
  summary: z.string(),
  cached: z.boolean(),
});

export type ShortcutParseResponse = z.infer<typeof ShortcutParseResponseSchema>;
