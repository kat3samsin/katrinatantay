import { initEinkScene, type BranchChangeDetail } from './eink-scene';
import { getCachedPost, showWritingArticleView, showWritingListView } from './writing-reader';

const content = document.querySelector<HTMLElement>('.branch-content');
const panels = [...document.querySelectorAll<HTMLElement>('[data-branch]')];
const coverLinks = [...document.querySelectorAll<HTMLAnchorElement>('[data-leaf], a.meadow-contact')];
const currentLabel = document.querySelector<HTMLElement>('.branch-current');
const backLink = document.querySelector<HTMLAnchorElement>('.branch-back');

const names: Record<string, string> = {
  work: 'My work',
  projects: 'Things I make',
  writing: 'Writing',
  about: 'About me',
  library: 'The library',
  homepages: 'Past designs',
  contact: 'Get in touch',
};

const aliases: Record<string, string> = {
  cv: 'work',
  skills: 'work',
  fun: 'projects',
  musings: 'writing',
};

let returnLink: HTMLAnchorElement | null = null;

function parseHashRoute(rawHash: string): { selected: string; postSlug: string } {
  const target = rawHash.replace(/^#/, '');
  if (!target) return { selected: '', postSlug: '' };

  if (target.startsWith('writing/')) {
    const rawSlug = target.slice('writing/'.length).replace(/\/+$/, '');
    let postSlug = rawSlug;
    try {
      postSlug = decodeURIComponent(rawSlug);
    } catch {
      // Keep raw slug if malformed percent-encoding
    }
    return { selected: 'writing', postSlug };
  }

  const branch = aliases[target] || target;
  const selected = Object.hasOwn(names, branch) ? branch : '';
  return { selected, postSlug: '' };
}

function showBranch(focus = false) {
  if (!content) return;
  const { selected, postSlug } = parseHashRoute(location.hash);
  const side: 'left' | 'right' = ['work', 'library', 'homepages'].includes(selected) ? 'left' : 'right';

  for (const link of coverLinks) {
    const active = link.hash === `#${selected}`;
    link.classList.toggle('is-selected', active);
    if (active) returnLink = link;
  }
  document.documentElement.dataset.branchView = selected;
  document.documentElement.dataset.branchSide = side;
  document.documentElement.classList.toggle('branch-open', Boolean(selected));

  content.hidden = !selected;
  panels.forEach((panel) => {
    panel.hidden = panel.dataset.branch !== selected;
  });

  if (backLink) {
    if (selected === 'writing' && postSlug) {
      backLink.href = '#writing';
      backLink.textContent = '← writing';
      backLink.setAttribute('aria-label', 'Back to all writing');
    } else {
      backLink.href = '#';
      backLink.textContent = '← back';
      backLink.setAttribute('aria-label', 'Back to the tree');
    }
  }

  if (currentLabel) {
    currentLabel.textContent = names[selected] || '';
  }

  if (selected === 'writing') {
    if (postSlug) {
      const cached = getCachedPost(postSlug);
      document.title = cached
        ? `${cached.title} | Katrina Tantay`
        : 'Writing | Katrina Tantay';
      showWritingArticleView(postSlug, (title) => {
        if (parseHashRoute(location.hash).postSlug === postSlug) {
          document.title = `${title} | Katrina Tantay`;
        }
      });
    } else {
      document.title = 'Writing | Katrina Tantay';
      showWritingListView();
    }
  } else {
    document.title = selected
      ? `${names[selected]} | Katrina Tantay`
      : 'Katrina Tantay | Applied AI Engineer';
  }

  window.scrollTo({ top: 0, behavior: 'instant' });

  const routeKey = selected === 'writing' && postSlug ? `writing/${postSlug}` : selected;
  document.dispatchEvent(
    new CustomEvent<BranchChangeDetail>('eink:branchchange', {
      detail: { selected, side, routeKey },
    }),
  );

  if (focus && selected) {
    const activePanel = panels.find((panel) => panel.dataset.branch === selected);
    const heading =
      selected === 'writing' && postSlug
        ? activePanel?.querySelector<HTMLElement>('[data-writing-article-title]')
        : activePanel?.querySelector<HTMLElement>('h2');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus({ preventScroll: true });
  } else if (focus) {
    const destination = returnLink || coverLinks[0];
    destination?.focus({ preventScroll: true });
  }
}

document.addEventListener('click', (event) => {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }
  const anchor = event.target instanceof Element ? event.target.closest('a') : null;
  if (!anchor) return;
  const url = new URL(anchor.getAttribute('href') || '', location.href);
  if (url.origin !== location.origin || url.pathname !== location.pathname) return;
  const { selected } = parseHashRoute(url.hash);
  if (
    !selected &&
    !anchor.classList.contains('branch-back') &&
    !anchor.classList.contains('site-wordmark')
  ) {
    return;
  }
  event.preventDefault();
  history.pushState(null, '', url.hash || location.pathname);
  showBranch(true);
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && document.documentElement.classList.contains('branch-open')) {
    const { selected, postSlug } = parseHashRoute(location.hash);
    const nextUrl = selected === 'writing' && postSlug ? '#writing' : location.pathname;
    history.pushState(null, '', nextUrl);
    showBranch(true);
  }
});

window.addEventListener('popstate', () => showBranch(true));
window.addEventListener('hashchange', () => showBranch(true));

// Sync initial route state BEFORE initializing the e-ink scene so deep links (#work, #writing/slug, etc.) render immediately.
showBranch(false);
initEinkScene();
