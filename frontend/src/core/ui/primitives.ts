/*! MAXNET Router OS | Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved. */

export type ActionButtonVariant = 'default' | 'primary' | 'danger' | 'ghost' | 'outline';
export type ActionButtonSize = 'sm' | 'md';
export type StatusPillTone = 'good' | 'fair' | 'poor' | 'info' | 'neutral';

export interface ToggleRowOptions {
  id: string;
  label: string;
  sub?: string;
  checked?: boolean;
  disabled?: boolean;
  /** Inline JS handler expression evaluated on change (e.g., "saveFoo(this.checked)"). */
  onChange?: string;
  /** Trusted SVG/icon markup rendered before the label. */
  icon?: string;
  /** Optional CSS accent color token for the icon container. */
  accent?: string;
}

export interface ActionButtonOptions {
  id?: string;
  label: string;
  variant?: ActionButtonVariant;
  size?: ActionButtonSize;
  /** Trusted SVG/icon markup rendered before the label. */
  icon?: string;
  /** Inline JS handler expression evaluated on click. */
  onClick?: string;
  disabled?: boolean;
}

export interface StatusPillOptions {
  label: string;
  tone?: StatusPillTone;
  mono?: boolean;
}

export interface SurfaceGroupOptions {
  title?: string;
  rightLabel?: string;
  /** Pre-rendered trusted HTML rows/content inside the group container. */
  content: string;
}

export interface RadioRowOptions {
  id?: string;
  label: string;
  sub?: string;
  selected?: boolean;
  /** Inline JS handler expression evaluated on click. */
  onClick?: string;
  /** Trusted SVG/icon markup rendered alongside the label. */
  icon?: string;
  badge?: string;
}

export interface SegmentedTabItem {
  id: string;
  label: string;
}

export interface SegmentedTabsOptions {
  id: string;
  tabs: SegmentedTabItem[];
  activeId: string;
  /** Window function name invoked with the selected tab id, e.g. "switchMyTab". */
  onSelect?: string;
}

export interface EmptyStateOptions {
  title: string;
  sub?: string;
  /** Trusted SVG/icon markup rendered above the title. */
  icon?: string;
  /** Pre-rendered trusted HTML action button/link snippet. */
  actionHtml?: string;
}

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

function escapeAttr(value: unknown): string {
  return escapeHtml(value);
}

function escapeJsSingle(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function isSafeHandlerName(name: string): boolean {
  return /^[A-Za-z_$][A-Za-z0-9_$.]*$/.test(name);
}

function safeCssColor(color: string | undefined): string {
  if (!color) return '';
  const trimmed = color.trim();
  return /^[#(),.%\sA-Za-z0-9_-]+$/.test(trimmed) ? trimmed : '';
}

export function renderToggleRow(opts: ToggleRowOptions): string {
  const idAttr = escapeAttr(opts.id);
  const label = escapeHtml(opts.label);
  const sub = opts.sub ? `<span class="setting-label-sub">${escapeHtml(opts.sub)}</span>` : '';
  const checkedAttr = opts.checked ? ' checked' : '';
  const disabledAttr = opts.disabled ? ' disabled' : '';
  const changeAttr = opts.onChange ? ` onchange="${escapeAttr(opts.onChange)}"` : '';
  const accent = safeCssColor(opts.accent);
  const iconStyle = accent ? ` style="color:${escapeAttr(accent)};"` : '';
  const iconHtml = opts.icon ? `<div class="snc-icon-box"${iconStyle}>${opts.icon}</div>` : '';

  return (
    `<div class="setting-row-item">` +
      `${iconHtml}` +
      `<div class="setting-label-col">` +
        `<span class="setting-label-bold">${label}</span>` +
        `${sub}` +
      `</div>` +
      `<div class="toggle-wrap-cell">` +
        `<label class="toggle-switch">` +
          `<input type="checkbox" id="${idAttr}"${checkedAttr}${disabledAttr}${changeAttr}>` +
          `<span class="toggle-slider"></span>` +
        `</label>` +
      `</div>` +
    `</div>`
  );
}

export function renderActionButton(opts: ActionButtonOptions): string {
  const variant = opts.variant ?? 'default';
  const size = opts.size ?? 'md';
  const classes = ['mh-btn'];
  if (variant === 'primary') classes.push('btn-primary');
  else if (variant === 'danger') classes.push('btn-danger');
  else if (variant === 'outline') classes.push('btn-outline');
  else if (variant === 'ghost') classes.push('mn-btn-ghost');
  if (size === 'sm') classes.push('btn-sm');

  const idAttr = opts.id ? ` id="${escapeAttr(opts.id)}"` : '';
  const disabledAttr = opts.disabled ? ' disabled' : '';
  const clickAttr = opts.onClick ? ` onclick="${escapeAttr(opts.onClick)}"` : '';
  const iconHtml = opts.icon ? `<span class="mn-btn-icon" aria-hidden="true">${opts.icon}</span>` : '';

  return (
    `<button type="button" class="${classes.join(' ')}"${idAttr}${disabledAttr}${clickAttr}>` +
      `${iconHtml}<span>${escapeHtml(opts.label)}</span>` +
    `</button>`
  );
}

export function renderStatusPill(opts: StatusPillOptions): string {
  const tone = opts.tone ?? 'neutral';
  const classes = ['mn-pill', `mn-pill-${tone}`];
  if (opts.mono) classes.push('mn-pill-mono');
  return `<span class="${classes.join(' ')}">${escapeHtml(opts.label)}</span>`;
}

export function renderSurfaceGroup(opts: SurfaceGroupOptions): string {
  const hasHeader = Boolean(opts.title || opts.rightLabel);
  const rightHtml = opts.rightLabel
    ? `<span class="setting-label-sub" style="margin-top:0;">${escapeHtml(opts.rightLabel)}</span>`
    : '';
  const headerHtml = hasHeader
    ? (
      `<div class="setting-section-header" style="display:flex;align-items:center;justify-content:space-between;gap:8px;">` +
        `<span>${escapeHtml(opts.title ?? '')}</span>` +
        `${rightHtml}` +
      `</div>`
    )
    : '';

  return (
    `<div class="mn-grp-block">` +
      `${headerHtml}` +
      `<div class="mn-surface-group">${opts.content}</div>` +
    `</div>`
  );
}

export function renderRadioRow(opts: RadioRowOptions): string {
  const isSelected = Boolean(opts.selected);
  const idAttr = opts.id ? ` id="${escapeAttr(opts.id)}"` : '';
  const clickAttr = opts.onClick ? ` onclick="${escapeAttr(opts.onClick)}"` : '';
  const iconHtml = opts.icon ? `<span class="snc-icon-box" aria-hidden="true">${opts.icon}</span>` : '';
  const badgeHtml = opts.badge
    ? `<span class="mn-pill mn-pill-neutral">${escapeHtml(opts.badge)}</span>`
    : '';
  const subHtml = opts.sub ? `<span class="setting-label-sub">${escapeHtml(opts.sub)}</span>` : '';

  return (
    `<button type="button" class="opmode-radio-row${isSelected ? ' active' : ''}" role="radio" aria-checked="${isSelected ? 'true' : 'false'}"${idAttr}${clickAttr}>` +
      `<span class="opmode-radio-indicator" aria-hidden="true"><span class="opmode-radio-dot"></span></span>` +
      `${iconHtml}` +
      `<span class="setting-label-col">` +
        `<span class="setting-label-bold">${escapeHtml(opts.label)}${badgeHtml}</span>` +
        `${subHtml}` +
      `</span>` +
    `</button>`
  );
}

export function renderSegmentedTabs(opts: SegmentedTabsOptions): string {
  const count = opts.tabs.length;
  const modClass = count === 2 || count === 4 || count === 5 ? ` tr-view-tabs-${count}` : '';
  const canInvoke = Boolean(opts.onSelect && isSafeHandlerName(opts.onSelect));

  const tabsHtml = opts.tabs.map((tab) => {
    const active = tab.id === opts.activeId;
    const clickAttr = canInvoke
      ? ` onclick="${escapeAttr(`${opts.onSelect}('${escapeJsSingle(tab.id)}')`)}"`
      : '';
    return (
      `<button type="button" role="tab" aria-selected="${active ? 'true' : 'false'}" ` +
      `class="tr-view-tab${active ? ' is-active' : ''}" data-tab-id="${escapeAttr(tab.id)}"${clickAttr}>` +
        `${escapeHtml(tab.label)}` +
      `</button>`
    );
  }).join('');

  return `<div class="tr-view-tabs${modClass}" id="${escapeAttr(opts.id)}" role="tablist">${tabsHtml}</div>`;
}

export function renderEmptyState(opts: EmptyStateOptions): string {
  const iconHtml = opts.icon ? `<div class="mn-empty-icon" aria-hidden="true">${opts.icon}</div>` : '';
  const subHtml = opts.sub ? `<div class="setting-label-sub">${escapeHtml(opts.sub)}</div>` : '';
  const actionHtml = opts.actionHtml ? `<div style="margin-top:10px;">${opts.actionHtml}</div>` : '';

  return (
    `<div class="mn-empty-state">` +
      `${iconHtml}` +
      `<div class="setting-label-bold">${escapeHtml(opts.title)}</div>` +
      `${subHtml}` +
      `${actionHtml}` +
    `</div>`
  );
}

export const MAXNET_UI = {
  escapeHtml,
  renderToggleRow,
  renderActionButton,
  renderStatusPill,
  renderSurfaceGroup,
  renderRadioRow,
  renderSegmentedTabs,
  renderEmptyState,
} as const;

export type MaxnetUiKit = typeof MAXNET_UI;
