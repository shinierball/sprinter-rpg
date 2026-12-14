/**
 * The window behaviour of a sheet that hosts page 0: the tab and part are added where the actor's type is offered it,
 * a sheet can open on it, the tab strip collapses while it shows, and its size is remembered. Both the crawler family's
 * sheet and the vehicle sheet extend this; each builds `context.pageZero` itself (`preparePageZero`).
 */
import { pageZeroOffered } from './blocks.mjs';
import { PAGE_ZERO_PART_ID, PAGE_ZERO_TAB, PAGE_ZERO_TEMPLATE, PAGE_ZERO_PARTIALS } from './context.mjs';
import { configurePageZeroOpening, onPageZeroPosition, onPageZeroTabChange, pageZeroInitialTab, syncPageZeroWindowClass } from './window.mjs';

export const PageZeroHostMixin = (Base) => class PageZeroHost extends Base {
  /** The page 0 tab's label; a sheet outside the numbered crawler family sets its own. */
  static PAGE_ZERO_LABEL = PAGE_ZERO_TAB.label;

  /** The static TABS stay as they were; page 0 is put first only where it is offered. @override */
  _getTabsConfig(group) {
    const config = super._getTabsConfig(group);
    if (!config || group !== 'primary' || !pageZeroOffered(this.actor)) return config;
    return { ...config, initial: pageZeroInitialTab(this, config.initial), tabs: [{ ...PAGE_ZERO_TAB, label: this.constructor.PAGE_ZERO_LABEL }, ...config.tabs] };
  }

  /** A sheet opening on page 0 opens at the page 0 size. @override */
  _configureRenderOptions(options) {
    super._configureRenderOptions(options);
    configurePageZeroOpening(this, options);
  }

  /** The window class and size follow the tab. @override */
  changeTab(tab, group, options) {
    const before = this.tabGroups[group];
    const result = super.changeTab(tab, group, options);
    if (group === 'primary') onPageZeroTabChange(this, before);
    return result;
  }

  /** A resize on page 0 is remembered. @override */
  _onPosition(position) {
    super._onPosition?.(position);
    onPageZeroPosition(this, position);
  }

  /** The static PARTS stay as they were; the page 0 part follows the tab strip where it is offered. @override */
  _configureRenderParts(options) {
    const parts = super._configureRenderParts?.(options) ?? { ...this.constructor.PARTS };
    if (!pageZeroOffered(this.actor)) return parts;
    const { tabs, ...rest } = parts;
    return { tabs, [PAGE_ZERO_PART_ID]: { template: PAGE_ZERO_TEMPLATE, templates: [...PAGE_ZERO_PARTIALS], scrollable: [''] }, ...rest };
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    syncPageZeroWindowClass(this);
  }
};
