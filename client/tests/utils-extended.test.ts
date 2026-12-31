import { describe, it, expect } from 'vitest';
import { isEmbedMode, escapeHtmlAttr, buildFormIframeSnippet } from '../src/utils/embedUtils';
import { formatDateKR, formatTimeKR, formatLastSeenKR, isTodayKR, isYesterdayKR } from '../src/utils/timezone';
import { MAINT_PAGES, isPathMaintained } from '../src/config/maintPages';

describe('Client embedUtils', () => {
  it('detects embed mode from path or query string', () => {
    expect(isEmbedMode('/embed/opros/my-slug', '')).toBe(true);
    expect(isEmbedMode('/opros/my-slug', '?embed=1')).toBe(true);
    expect(isEmbedMode('/opros/my-slug', '?embed=true')).toBe(true);
    expect(isEmbedMode('/opros/my-slug', '')).toBe(false);
  });

  it('escapes HTML attributes and builds safe iframe snippet with optional autoHeight script', () => {
    expect(escapeHtmlAttr('Форма "A" <script>&x</script>')).toBe(
      'Форма &quot;A&quot; &lt;script&gt;&amp;x&lt;/script&gt;',
    );

    const basic = buildFormIframeSnippet({
      path: '/opros/',
      slug: 'team-survey',
      title: 'Опрос <команды>',
      origin: 'https://nexus-liberty.online',
      height: 600,
    });
    expect(basic).toContain('src="https://nexus-liberty.online/opros/team-survey?embed=1"');
    expect(basic).toContain('title="Опрос &lt;команды&gt;"');
    expect(basic).toContain('height="600"');
    expect(basic).not.toContain('<script>');

    const auto = buildFormIframeSnippet({
      path: '/reg',
      slug: 'forum-2026',
      title: 'Форум',
      origin: 'https://nexus-liberty.online',
      height: 100, // clamped to min 320
      autoHeight: true,
    });
    expect(auto).toContain('height="320"');
    expect(auto).toContain('window.addEventListener');
    expect(auto).toContain('forum-2026');
  });
});

describe('Client timezone utils', () => {
  it('formats dates/times, relative lastSeen, and today/yesterday checks', () => {
    const now = new Date();
    expect(formatDateKR(now)).toBeTruthy();
    expect(formatTimeKR(now)).toBeTruthy();

    expect(formatLastSeenKR(undefined)).toBe('Нет данных');
    expect(formatLastSeenKR(new Date().toISOString())).toBe('только что');
    expect(formatLastSeenKR(new Date(Date.now() - 5 * 60_000).toISOString())).toBe('5 мин назад');
    expect(formatLastSeenKR(new Date(Date.now() - 3 * 3600_000).toISOString())).toBe('3 ч назад');

    expect(isTodayKR(now)).toBe(true);
    expect(isYesterdayKR(new Date(Date.now() - 86400_000))).toBe(true);
  });
});

describe('Client maintPages matching', () => {
  it('matches maintained routes by exact or prefix path and never false-matches root /', () => {
    expect(MAINT_PAGES.length).toBeGreaterThan(10);
    expect(isPathMaintained('/', ['/'])).toBe(true);
    expect(isPathMaintained('/events', ['/'])).toBe(false);
    expect(isPathMaintained('/events', ['/events', '/projects'])).toBe(true);
    expect(isPathMaintained('/events/123', ['/events'])).toBe(true);
    expect(isPathMaintained('/events-other', ['/events'])).toBe(false);
    expect(isPathMaintained('/surveys', ['/events'])).toBe(false);
  });
});
