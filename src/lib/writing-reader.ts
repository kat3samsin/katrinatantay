export interface EinkPost {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  date: string;
  formattedDate: string;
  featuredImage?: string;
}

interface WordPressApiPost {
  id: number;
  slug: string;
  title?: { rendered?: string };
  excerpt?: { rendered?: string };
  content?: { rendered?: string };
  date: string;
  _embedded?: {
    'wp:featuredmedia'?: Array<{
      source_url?: string;
    }>;
  };
}

const DEFAULT_WP_API = 'https://public-api.wordpress.com/wp/v2/sites/kat3samsinblog.wordpress.com';
const WP_BLOG_ORIGIN = 'https://kat3samsinblog.wordpress.com';

const postsBySlug = new Map<string, EinkPost>();
let orderedPosts: EinkPost[] = [];
let listFetchPromise: Promise<EinkPost[]> | null = null;
let hasLoadedList = false;

function getWpApiBase(): string {
  const section = document.querySelector<HTMLElement>('[data-branch="writing"]');
  return section?.dataset.wpApi || DEFAULT_WP_API;
}

function notifyContentUpdate() {
  document.dispatchEvent(new CustomEvent('eink:contentupdate'));
}

function decodeEntities(raw: string): string {
  const doc = new DOMParser().parseFromString(raw, 'text/html');
  return (doc.documentElement.textContent || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\[…\]/g, '…')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatDate(dateString: string): string {
  const parsed = new Date(dateString);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function truncateExcerpt(text: string, maxLen = 190): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen).replace(/\s+\S*$/, '').replace(/[.,;:\-–—]+$/, '');
  return `${cut}…`;
}

function normalizePost(raw: WordPressApiPost): EinkPost {
  return {
    id: raw.id,
    slug: raw.slug,
    title: decodeEntities(raw.title?.rendered || 'Untitled'),
    excerpt: truncateExcerpt(decodeEntities(raw.excerpt?.rendered || '')),
    content: raw.content?.rendered || '',
    date: raw.date,
    formattedDate: formatDate(raw.date),
    featuredImage: raw._embedded?.['wp:featuredmedia']?.[0]?.source_url || undefined,
  };
}

function sanitizeArticleHtml(html: string): DocumentFragment {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const blocked = parsed.body.querySelectorAll('script, style, iframe, object, embed, form, input, button, textarea, select');
  blocked.forEach((el) => el.remove());

  parsed.body.querySelectorAll('*').forEach((el) => {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on') || name === 'style' || name === 'srcset' || name === 'sizes') {
        el.removeAttribute(attr.name);
        continue;
      }
      if ((name === 'href' || name === 'src') && val.startsWith('javascript:')) {
        el.removeAttribute(attr.name);
      }
    }
    if (el.tagName === 'A') {
      const href = el.getAttribute('href') || '';
      if (/^https?:\/\//i.test(href)) {
        el.setAttribute('target', '_blank');
        el.setAttribute('rel', 'noopener noreferrer');
      }
    }
    if (el.tagName === 'IMG') {
      el.setAttribute('loading', 'lazy');
      el.setAttribute('decoding', 'async');
    }
  });

  const frag = document.createDocumentFragment();
  while (parsed.body.firstChild) {
    frag.appendChild(parsed.body.firstChild);
  }
  return frag;
}

function seedFromEmbeddedData() {
  if (orderedPosts.length > 0) return;
  const el = document.getElementById('eink-posts-data');
  if (!el?.textContent) return;
  try {
    const parsed = JSON.parse(el.textContent) as EinkPost[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      orderedPosts = parsed;
      hasLoadedList = true;
      for (const post of parsed) {
        postsBySlug.set(post.slug, post);
      }
    }
  } catch {
    // Ignore malformed embedded data and fall back to live fetch
  }
}

export function getCachedPost(slug: string): EinkPost | undefined {
  seedFromEmbeddedData();
  return postsBySlug.get(slug);
}

async function fetchPostsFromWordPress(): Promise<EinkPost[]> {
  seedFromEmbeddedData();
  if (hasLoadedList && orderedPosts.length > 0) return orderedPosts;
  if (listFetchPromise) return listFetchPromise;

  listFetchPromise = (async () => {
    try {
      const response = await fetch(`${getWpApiBase()}/posts?per_page=25&_embed`, {
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) return [];
      const data = (await response.json()) as WordPressApiPost[];
      if (!Array.isArray(data)) return [];
      const normalized = data.map(normalizePost);
      orderedPosts = normalized;
      hasLoadedList = normalized.length > 0;
      for (const post of normalized) {
        postsBySlug.set(post.slug, post);
      }
      return normalized;
    } catch {
      return [];
    } finally {
      listFetchPromise = null;
    }
  })();

  return listFetchPromise;
}

async function fetchSinglePostFromWordPress(slug: string): Promise<EinkPost | null> {
  seedFromEmbeddedData();
  const existing = postsBySlug.get(slug);
  if (existing) return existing;

  try {
    const response = await fetch(
      `${getWpApiBase()}/posts?slug=${encodeURIComponent(slug)}&_embed`,
      { signal: AbortSignal.timeout(8000) },
    );
    if (!response.ok) return null;
    const data = (await response.json()) as WordPressApiPost[];
    if (!Array.isArray(data) || data.length === 0) return null;
    const post = normalizePost(data[0]);
    postsBySlug.set(post.slug, post);
    return post;
  } catch {
    return null;
  }
}

function renderListDom(posts: EinkPost[], statusMessage?: string) {
  const listContainer = document.querySelector<HTMLElement>('[data-writing-list-body]');
  if (!listContainer) return;

  listContainer.textContent = '';

  if (posts.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    const p = document.createElement('p');
    p.className = 'writing-status';
    p.textContent = statusMessage || 'Posts coming soon.';
    empty.appendChild(p);

    if (statusMessage && !statusMessage.startsWith('Loading')) {
      const link = document.createElement('a');
      link.href = WP_BLOG_ORIGIN;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.className = 'section-link';
      link.textContent = 'Read on WordPress ↗';
      empty.appendChild(link);
    }

    listContainer.appendChild(empty);
    notifyContentUpdate();
    return;
  }

  const list = document.createElement('div');
  list.className = 'post-list';

  for (const post of posts) {
    const article = document.createElement('article');
    article.className = 'post-item';

    const link = document.createElement('a');
    link.href = `#writing/${encodeURIComponent(post.slug)}`;
    link.dataset.postSlug = post.slug;

    const time = document.createElement('time');
    time.textContent = post.formattedDate;

    const heading = document.createElement('h3');
    heading.textContent = post.title;

    link.appendChild(time);
    link.appendChild(heading);

    if (post.excerpt) {
      const excerpt = document.createElement('p');
      excerpt.className = 'post-item__excerpt';
      excerpt.textContent = post.excerpt;
      link.appendChild(excerpt);
    }

    article.appendChild(link);
    list.appendChild(article);
  }

  listContainer.appendChild(list);
  notifyContentUpdate();
}

function renderArticleDom(post: EinkPost | null, state: 'loading' | 'ready' | 'missing', slug: string) {
  const dateEl = document.querySelector<HTMLElement>('[data-writing-article-date]');
  const titleEl = document.querySelector<HTMLElement>('[data-writing-article-title]');
  const heroEl = document.querySelector<HTMLElement>('[data-writing-article-hero]');
  const bodyEl = document.querySelector<HTMLElement>('[data-writing-article-body]');
  const commentEl = document.querySelector<HTMLAnchorElement>('[data-writing-article-comment]');
  if (!dateEl || !titleEl || !heroEl || !bodyEl || !commentEl) return;

  heroEl.textContent = '';
  heroEl.hidden = true;
  bodyEl.textContent = '';

  if (state === 'loading') {
    dateEl.textContent = 'Musings';
    titleEl.textContent = 'Loading post…';
    commentEl.hidden = true;
    notifyContentUpdate();
    return;
  }

  if (state === 'missing' || !post) {
    dateEl.textContent = 'Musings';
    titleEl.textContent = 'Could not load this post.';
    const p = document.createElement('p');
    p.className = 'writing-status';
    p.textContent = 'Try again in a moment, or open it directly on WordPress.';
    bodyEl.appendChild(p);
    commentEl.href = `${WP_BLOG_ORIGIN}/${encodeURIComponent(slug)}/`;
    commentEl.textContent = 'Open on WordPress ↗';
    commentEl.hidden = false;
    notifyContentUpdate();
    return;
  }

  dateEl.textContent = post.formattedDate;
  titleEl.textContent = post.title;

  if (post.featuredImage) {
    const img = document.createElement('img');
    img.src = post.featuredImage;
    img.alt = '';
    img.className = 'writing-article__hero-img';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('load', notifyContentUpdate, { once: true });
    img.addEventListener('error', () => {
      heroEl.hidden = true;
      notifyContentUpdate();
    }, { once: true });
    heroEl.appendChild(img);
    heroEl.hidden = false;
  }

  const fragment = sanitizeArticleHtml(post.content);
  bodyEl.appendChild(fragment);
  bodyEl.querySelectorAll('img').forEach((img) => {
    img.addEventListener('load', notifyContentUpdate, { once: true });
    img.addEventListener('error', notifyContentUpdate, { once: true });
  });

  commentEl.href = `${WP_BLOG_ORIGIN}/${encodeURIComponent(post.slug)}/#respond`;
  commentEl.textContent = 'Leave a comment ↗';
  commentEl.hidden = false;
  notifyContentUpdate();
}

let activeSlugRequest = '';

export function showWritingListView() {
  seedFromEmbeddedData();
  activeSlugRequest = '';

  const listView = document.querySelector<HTMLElement>('[data-writing-list]');
  const articleView = document.querySelector<HTMLElement>('[data-writing-article]');
  if (listView) listView.hidden = false;
  if (articleView) articleView.hidden = true;

  if (orderedPosts.length === 0) {
    renderListDom([], 'Loading writing…');
    void fetchPostsFromWordPress().then((posts) => {
      if (activeSlugRequest) return;
      renderListDom(
        posts,
        posts.length === 0 ? 'Could not load posts right now.' : undefined,
      );
    });
  } else {
    notifyContentUpdate();
  }
}

export function showWritingArticleView(slug: string, onTitleReady?: (title: string) => void) {
  seedFromEmbeddedData();
  activeSlugRequest = slug;

  const listView = document.querySelector<HTMLElement>('[data-writing-list]');
  const articleView = document.querySelector<HTMLElement>('[data-writing-article]');
  if (listView) listView.hidden = true;
  if (articleView) articleView.hidden = false;

  const cached = postsBySlug.get(slug);
  if (cached) {
    renderArticleDom(cached, 'ready', slug);
    onTitleReady?.(cached.title);
    return;
  }

  renderArticleDom(null, 'loading', slug);
  void fetchSinglePostFromWordPress(slug).then((post) => {
    if (activeSlugRequest !== slug) return;
    if (post) {
      renderArticleDom(post, 'ready', slug);
      onTitleReady?.(post.title);
    } else {
      renderArticleDom(null, 'missing', slug);
    }
  });
}
