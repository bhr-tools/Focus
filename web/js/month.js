// The Month screen: one line per day, each session a block on a 24-hour
// track; the projects of the month above, renamed for that month by a click.
// Sessions are selected with Ctrl / Shift+click (phones: ⋯ → Select
// sessions, then taps) and then deleted or moved to a project together.

import { h } from './dom.js';
import { createSelection } from '/kit/js/select.js';
import { selectionBar } from '/kit/js/selbar.js';
import { MONTH_NAMES, clockMinutes, colorDot, formatClockShort, formatDuration, formatHM, readableTextColor, shiftMonth, toDatetimeLocal } from './format.js';
import { attachTooltip } from './tooltip.js';

const $ = (id) => document.getElementById(id);

let app = null;
let request = 0;
let bar = null;
let selecting = false; // select mode (phones): a tap selects instead of opening
let order = [];        // session ids of the month, in time order
let sessions = new Map(); // id → session (the first segment of it)
const selection = createSelection({ onChange: () => renderSelection() });

/** Ids of the selected sessions, in time order. */
export function selectedIds() {
  return order.filter((id) => selection.has(id));
}

export function selectedSessions() {
  return selectedIds().map((id) => sessions.get(id));
}

export function hasSelection() {
  return selection.size > 0;
}

export function startSelecting() {
  selecting = true;
  renderSelection();
}

export const isSelecting = () => selecting;

/** Clears the selection and leaves select mode; false when there was none. */
export function clearSelection() {
  const had = selection.size > 0 || selecting;
  selecting = false;
  selection.clear();
  renderSelection();
  return had;
}

function renderSelection() {
  for (const el of document.querySelectorAll('#month-body .session-block')) {
    el.classList.toggle('selected', selection.has(Number(el.dataset.id)));
  }
  bar?.update(selection.size, { selecting, prompt: 'Tap sessions to select' });
}

export async function loadMonth() {
  const { year, month } = app.state.month;
  $('month-label').textContent = `${MONTH_NAMES[month - 1]} ${year}`;
  const mine = ++request;
  let data;
  try {
    data = await app.api(`/api/month?year=${year}&month=${month}`);
  } catch (err) {
    app.toastError(`Cannot load the month: ${err.message}`);
    return;
  }
  if (mine === request) renderMonth(data); // ignore out-of-order answers
}

export function stepMonth(step) {
  app.state.month = shiftMonth(app.state.month, step);
  loadMonth();
}

export function thisMonth() {
  const today = new Date();
  app.state.month = { year: today.getFullYear(), month: today.getMonth() + 1 };
  loadMonth();
}

function renderMonth(data) {
  $('month-total').textContent = formatDuration(data.total_seconds);
  $('month-legend').replaceChildren(...(data.projects.length
    ? data.projects.map((p) => h('button', {
      type: 'button', class: 'legend-item', title: `Rename “${p.name}” for ${data.month_name}`,
      onclick: () => app.renameProject(p.name, data.year, data.month),
    }, colorDot(p.color), h('span', null, p.name)))
    : [h('span', { class: 'legend-empty' }, 'No activity this month')]));

  order = [];
  sessions = new Map();
  for (const day of data.days) {
    for (const seg of day.sessions) {
      if (!sessions.has(seg.id)) order.push(seg.id);
      sessions.set(seg.id, sessions.get(seg.id) || seg);
    }
  }
  const todayKey = toDatetimeLocal(new Date()).slice(0, 10);
  $('month-body').replaceChildren(...data.days.map((day) => {
    const track = h('div', { class: 'track' });
    for (const seg of day.sessions) {
      const segStart = new Date(seg.segment_start);
      const segEnd = new Date(seg.segment_end);
      // Wall-clock positions stay right on 23 h / 25 h daylight-saving days.
      const startMin = clockMinutes(segStart);
      const endMin = toDatetimeLocal(segEnd).slice(0, 10) === day.date ? clockMinutes(segEnd) : 1440;
      const block = h('button', {
        type: 'button', class: ['session-block', selection.has(seg.id) && 'selected'],
        attrs: { 'aria-label': `${seg.project_name}, ${formatHM(segStart)} to ${formatHM(segEnd)}`, 'data-id': String(seg.id) },
        onclick: (e) => {
          if (selection.click(e, seg.id, order)) return;
          if (selecting) selection.toggle(seg.id);
          else app.editSession(seg);
        },
      }, h('span', null, seg.project_name));
      Object.assign(block.style, {
        left: `${(startMin / 1440) * 100}%`,
        width: `max(${(Math.max(endMin - startMin, 0) / 1440) * 100}%, 3px)`,
        backgroundColor: seg.project_color,
        color: readableTextColor(seg.project_color),
      });
      const start = new Date(seg.start_time);
      const end = new Date(seg.end_time);
      attachTooltip(block, [h('b', null, seg.project_name), h('br'), `${formatHM(start)} – ${formatHM(end)} · ${formatDuration(seg.duration_seconds)}`]);
      track.append(block);
    }
    const weekStart = day.day_of_week === 1 || day.day_number === 1;
    return h('tr', {
      class: ['day-row', (day.day_of_week === 0 || day.day_of_week === 6) && 'weekend', day.date === todayKey && 'today', day.date > todayKey && 'future'],
    },
    h('td', { class: 'col-date' },
      h('span', { class: 'day-full' }, weekStart ? h('span', { class: 'week-num' }, `W${day.week_number}`) : null, `${day.day_name} ${day.day_number}`),
      h('span', { class: 'day-short' }, String(day.day_number))),
    h('td', { class: 'col-track' }, track),
    h('td', { class: 'col-total' }, day.total_seconds > 0 ? formatClockShort(day.total_seconds) : ''));
  }));
  selection.retain(order);
  renderSelection();
}

export function initMonth(theApp) {
  app = theApp;
  bar = selectionBar({
    actions: [
      { label: 'Project', hint: 'm', run: () => app.moveSessions(selectedSessions()) },
      { label: 'Delete', hint: 'd', danger: true, run: () => app.deleteSessions(selectedSessions()) },
    ],
    onClear: clearSelection,
  });
  document.querySelectorAll('#month-stepper .stepper-arrow').forEach((btn) => {
    btn.addEventListener('click', () => stepMonth(Number(btn.dataset.step)));
  });
  $('month-label').addEventListener('click', thisMonth);
  for (const id of ['btn-add-activity', 'fab-add-activity']) $(id).addEventListener('click', () => app.editSession(null));
  $('hour-scale').replaceChildren(...Array.from({ length: 24 }, (_, hour) => {
    const label = h('span', { class: ['hour-label', hour % 3 === 0 && 'major'] }, String(hour));
    label.style.left = `${((hour + 0.5) / 24) * 100}%`;
    return label;
  }));
}
