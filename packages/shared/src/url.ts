export const ALLOWED_XHS_HOSTS = new Set<string>([
  'xhslink.com',
  'www.xiaohongshu.com',
  'xiaohongshu.com',
  'm.xiaohongshu.com',
]);

export const ALLOWED_MEDIA_HOST_SUFFIXES = [
  '.xhscdn.com',
  '.xiaohongshu.com',
] as const;

const URL_CANDIDATE_REGEX = /https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/gi;
const TRAILING_PUNCTUATION_REGEX = /[，。！？、；："'”’）)】\]}>.,!?;:]+$/;
const NOTE_ID_PATTERNS = [
  /\/explore\/([a-f0-9]{24})/i,
  /\/discovery\/item\/([a-f0-9]{24})/i,
  /\/user\/profile\/[a-f0-9]{24}\/([a-f0-9]{24})/i,
];

/**
 * Strip trailing Chinese/English punctuation commonly attached to pasted share URLs.
 */
function trimTrailingPunctuation(rawUrl: string): string {
  let cleaned = rawUrl.trim();
  while (TRAILING_PUNCTUATION_REGEX.test(cleaned)) {
    cleaned = cleaned.replace(TRAILING_PUNCTUATION_REGEX, '');
  }
  return cleaned;
}

/**
 * Check if a URL uses HTTP(S) and points strictly to an allowed Xiaohongshu host.
 */
export function isAllowedXhsUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    return ALLOWED_XHS_HOSTS.has(hostname);
  } catch {
    return false;
  }
}

/**
 * Check if a media URL points to an allowed Xiaohongshu CDN domain (anti-SSRF guard).
 */
export function isAllowedMediaUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    return ALLOWED_MEDIA_HOST_SUFFIXES.some(
      (suffix) => hostname.endsWith(suffix) && hostname.length > suffix.length
    );
  } catch {
    return false;
  }
}

/**
 * Extract the first valid Xiaohongshu URL from raw share text or direct URL input.
 */
export function extractXhsUrl(rawInput: string): string | null {
  if (!rawInput || !rawInput.trim()) {
    return null;
  }

  const matches = rawInput.match(URL_CANDIDATE_REGEX);
  if (!matches) {
    return null;
  }

  for (const rawCandidate of matches) {
    const candidate = trimTrailingPunctuation(rawCandidate);
    if (isAllowedXhsUrl(candidate)) {
      return candidate;
    }
  }

  return null;
}

/**
 * Extract the 24-hex Xiaohongshu noteId from a resolved note URL.
 */
export function extractNoteIdFromUrl(urlStr: string): string | null {
  try {
    const parsed = new URL(urlStr);
    for (const pattern of NOTE_ID_PATTERNS) {
      const match = parsed.pathname.match(pattern);
      if (match?.[1]) {
        return match[1].toLowerCase();
      }
    }
    return null;
  } catch {
    return null;
  }
}
