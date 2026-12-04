/**
 * Sprinter RPG: the Workbench's search results. The bin's search box also lists, as condition chips, the other tags the target
 * row's roles allow (`searchConditions`). The chips are drawn into a region of the bin with the DOM's own calls, so typing
 * narrows the list without drawing the window again (the search box keeps focus); every typed text (a tag's label) is set as
 * text, never as markup. The same function draws them after the window is drawn.
 */

/**
 * Fill the results region with a chip per match, and a line counting the matches not listed.
 * @param {Element|null} region the bin's `[data-search-chips]` element
 * @param {{ chips: Array<{ partId: string, label: string, tag: string, group: string }>, more: number }} result `searchConditions`'s answer
 * @param {{ title: string, more: (count: number) => string }} words the localised heading and the "and N more" line
 * @returns {void}
 */
export function renderSearchChips(region, { chips, more }, words) {
  if (!region) return;
  const doc = region.ownerDocument;
  region.replaceChildren();
  region.toggleAttribute('hidden', !chips.length);
  if (!chips.length) return;
  const title = doc.createElement('h4');
  title.className = 'cog-wb-group-title';
  title.textContent = words.title;
  const list = doc.createElement('div');
  list.className = 'cog-wb-parts';
  for (const chip of chips) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'cog-wb-part';
    button.dataset.action = 'addPart';
    button.dataset.partId = chip.partId;
    button.dataset.condition = 'true';
    button.dataset.search = `${chip.label} ${chip.tag}`;
    button.dataset.tooltipText = `${chip.group}: ${chip.tag}`;
    const swatch = doc.createElement('span');
    swatch.className = 'cog-wb-swatch cog-wb-c-neutral';
    const label = doc.createElement('span');
    label.className = 'cog-wb-part-label';
    label.textContent = chip.label;
    button.append(swatch, label);
    list.append(button);
  }
  region.append(title, list);
  if (more > 0) {
    const note = doc.createElement('p');
    note.className = 'cog-wb-search-more';
    note.textContent = words.more(more);
    region.append(note);
  }
}
