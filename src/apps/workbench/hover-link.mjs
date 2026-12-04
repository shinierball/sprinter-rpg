/**
 * Sprinter RPG: hover linking in the Workbench. Pointing at a sentence outlines the marks it describes on the drawing, and
 * pointing at a mark outlines its sentence. The link is data: a mark carries `data-path` (where its part was found in the
 * draft) and a sentence lists the paths of the parts under it in `data-link-paths` (space separated).
 */

/** The class an outlined mark or sentence carries (the window styles it). */
const LINKED = 'cog-wb-linked';

/** The link paths a sentence element lists. */
const pathsOf = (sentence) => String(sentence.dataset.linkPaths ?? '').split(' ').filter(Boolean);

/**
 * @param {Element} root the window's element
 * @returns {void}
 */
export function bindHoverLink(root) {
  const clear = () => { for (const el of root.querySelectorAll(`.${LINKED}`)) el.classList.remove(LINKED); };

  const show = (event) => {
    clear();
    const sentence = event.target?.closest?.('[data-link-paths]');
    if (sentence && root.contains(sentence)) {
      const paths = pathsOf(sentence);
      for (const mark of root.querySelectorAll('[data-path].cog-wb-mark')) if (paths.includes(mark.dataset.path)) mark.classList.add(LINKED);
      if (paths.length) sentence.classList.add(LINKED);
      return;
    }
    const mark = event.target?.closest?.('.cog-wb-mark[data-path]');
    if (!mark) return;
    for (const line of root.querySelectorAll('[data-link-paths]')) {
      if (pathsOf(line).includes(mark.dataset.path)) { line.classList.add(LINKED); mark.classList.add(LINKED); }
    }
  };

  for (const type of ['mouseover', 'focusin']) root.addEventListener(type, show);
  for (const type of ['mouseout', 'focusout']) root.addEventListener(type, clear);
}
