// SECT-01: which pages of the app are off (ME.hide, sent by the server), and taking links to them away.
// Detail pages follow the page they open from.
const PART_OF = { playbook: 'playbooks', strategy: 'strategies', luach: 'extras', optionschain: 'options', assist: 'account', 'open-account': 'account', speedlab: 'ofi' };
export const isOff = (hide, page) => !!hide?.length && hide.includes(PART_OF[page] || page);

// A link to a page that is off: hidden when it stands on its own, plain text when it is part of a sentence.
const inSentence = a => {
  if (a.firstElementChild) return false;
  const text = n => (n?.nodeType === 3 ? n.textContent.trim() : ''); // words right next to it, not another link
  return /[a-z,]$/i.test(text(a.previousSibling)) || /^[a-z,(]/i.test(text(a.nextSibling));
};
export function dropLinks(root, off) {
  for (const a of root.querySelectorAll('a[href^="#/"]:not(.secoff)')) {
    if (a.closest('#nav, #tabs, .admintabs, [data-seckeep]') || !off(a.getAttribute('href'))) continue;
    if (inSentence(a)) { a.removeAttribute('href'); a.classList.add('secplain'); } else a.classList.add('secoff');
  }
}
// Pages fill in over time, so new links are checked as they appear (once per frame, and only while something is off).
export function watchLinks(off, any) {
  let queued = false;
  const run = () => { queued = false; if (any()) dropLinks(document.body, off); };
  new MutationObserver(() => { if (!queued && any()) { queued = true; requestAnimationFrame(run); } }).observe(document.body, { childList: true, subtree: true });
}
export const OFF_PAGE = '<h1>Not available right now</h1><div class="card"><p>This page is closed for the moment. Anything you saved here is safe.</p><p style="margin-bottom:0"><a class="btnlink" href="#/dashboard">Back to Home</a></p></div>';
