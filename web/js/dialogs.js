// Focus's dialogs, on the kit's: editing an activity, moving or deleting
// sessions, renaming a project, the ⋯ menu (select, export, import,
// command-line logins).

import { h } from './dom.js';
import { openMenu, openModal, toast } from '/kit/js/overlay.js';
import { dateField, timeField } from '/kit/js/datefield.js';
import { MONTH_NAMES, canonicalProjectName } from './format.js';
import { createProjectPicker } from './picker.js';
import { hideTooltip } from './tooltip.js';

const $ = (id) => document.getElementById(id);

let app = null;

const field = (label, input) => h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), input);
const errorLine = () => h('div', { class: 'form-error', hidden: true });
const showError = (el, message) => {
  el.textContent = message;
  el.hidden = !message;
};

/** A project field with the picker, for a dialog. */
function projectField(value) {
  const input = h('input', { type: 'text', class: 'input', value, required: true, autocomplete: 'off', spellcheck: false });
  const wrap = h('div', { class: 'project-picker' }, input);
  const picker = createProjectPicker(input, { projects: () => ({ all: app.state.allProjects, month: app.state.monthProjects }) });
  return { input, wrap, picker };
}

const pad = (n) => String(n).padStart(2, '0');
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const clockOf = (d) => d.getHours() * 60 + d.getMinutes();
/** The moment of a day (ISO) and minutes after its midnight (≥ 1440: the next days). */
const at = (day, minutes) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 0, minutes);
};

/** A session as the API takes it back (to restore it, or undo an edit). */
const sessionBody = (s) => ({
  project_name: s.project_name, start_time: s.start_time, end_time: s.end_time,
});

/**
 * A start and an end, each a day and a time (kit fields). Moving the start
 * keeps the duration; the end's times show the duration from the start
 * when both are on the same day.
 */
function rangeFields(start, end) {
  const startDay = dateField({ value: isoDay(start), optional: false, past: true, label: 'Start day', onChange: (d) => moveStart(at(d, clockOf(start))) });
  const startTime = timeField({ value: clockOf(start), label: 'Start time', onChange: (m) => moveStart(at(isoDay(start), m)) });
  const endDay = dateField({ value: isoDay(end), optional: false, past: true, label: 'End day', onChange: (d) => setEnd(at(d, clockOf(end))) });
  const endTime = timeField({
    value: clockOf(end), label: 'End time',
    after: () => (isoDay(start) === isoDay(end) ? clockOf(start) : null),
    onChange: (m) => setEnd(at(isoDay(end), m)),
  });
  function setEnd(next) {
    end = next;
    endDay.value = isoDay(end);
    endTime.value = clockOf(end);
  }
  function moveStart(next) {
    const shift = next - start;
    start = next;
    startDay.value = isoDay(start);
    startTime.value = clockOf(start);
    setEnd(new Date(end.getTime() + shift));
  }
  const row = (day, time) => h('div', { class: 'datetime-row' }, day.el, time.el);
  return {
    start: h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Start'), row(startDay, startTime)),
    end: h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'End'), row(endDay, endTime)),
    /** The range, with what is typed but not yet read. */
    value() {
      for (const f of [startDay, startTime, endDay, endTime]) void f.value;
      return { start, end };
    },
  };
}

/** Edits a session (or a month segment of one); null adds one. */
export function editSession(session) {
  hideTooltip();
  const isNew = !session;
  let start;
  let end;
  if (isNew) {
    end = new Date();
    end.setSeconds(0, 0);
    start = new Date(end.getTime() - 3600000);
  } else {
    start = new Date(session.start_time);
    end = new Date(session.end_time);
  }
  const project = projectField(isNew ? (app.state.timer?.project || '') : session.project_name);
  const range = rangeFields(start, end);
  const error = errorLine();
  const save = async () => {
    const { start: from, end: to } = range.value();
    if (to <= from) return showError(error, 'The end must be after the start.');
    if (!project.input.value.trim()) return showError(error, 'Choose a project.');
    const body = { project_name: canonicalProjectName(project.input.value), start_time: from.toISOString(), end_time: to.toISOString() };
    try {
      if (isNew) {
        const made = await app.api('/api/sessions', { method: 'POST', body: { ...body, mode: 'pomodoro' } });
        app.undos.push({ label: 'Activity added', undo: () => removeQuietly(made.id) });
      } else {
        await app.api(`/api/sessions/${session.id}`, { method: 'PUT', body });
        const old = sessionBody(session);
        app.undos.push({ label: 'Activity saved', undo: () => putBack(session.id, old) });
      }
      modal.close();
      app.refreshData();
    } catch (err) {
      showError(error, `Could not save: ${err.message}`);
    }
  };
  // Undone with u or from the toast: no confirmation.
  const remove = () => {
    modal.close();
    deleteSessions([session]);
  };
  const form = h('form', { class: 'auth-form', onsubmit: (e) => { e.preventDefault(); save(); } },
    field('Project', project.wrap),
    range.start,
    range.end,
    error,
    h('button', { type: 'submit', hidden: true }));
  const modal = openModal({
    title: isNew ? 'Add activity' : 'Edit activity',
    className: 'session-dialog has-picker',
    body: form,
    footer: [
      isNew ? null : h('button', { type: 'button', class: 'button ghost danger-text footer-start', onclick: remove }, 'Delete'),
      h('button', { type: 'button', class: 'button', onclick: () => modal.close() }, 'Cancel'),
      h('button', { type: 'button', class: 'button primary', onclick: save }, isNew ? 'Add' : 'Save'),
    ],
    autofocus: isNew,
    onClose: () => project.picker.destroy(),
  });
  if (isNew) project.input.select();
}

async function removeQuietly(id) {
  await app.api(`/api/sessions/${id}`, { method: 'DELETE' });
  app.refreshData();
}

async function putBack(id, body) {
  await app.api(`/api/sessions/${id}`, { method: 'PUT', body });
  app.refreshData();
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Deletes sessions; undo records them again (same uuid, times and note). */
export async function deleteSessions(list) {
  if (!list.length) return;
  const done = [];
  const entry = app.undos.push({
    label: list.length === 1 ? 'Activity deleted' : `${plural(list.length, 'session')} deleted`,
    undo: async () => {
      for (const s of done) {
        await app.api('/api/sessions', {
          method: 'POST',
          body: { ...sessionBody(s), uuid: s.uuid, mode: s.mode, note: s.note, duration_seconds: s.duration_seconds },
        });
      }
      app.refreshData();
    },
  });
  for (const s of list) {
    try {
      await app.api(`/api/sessions/${s.id}`, { method: 'DELETE' });
      done.push(s);
    } catch (err) {
      app.toastError(`Could not delete: ${err.message}`);
      break;
    }
  }
  if (!done.length) entry.cancel();
  app.clearSelection();
  app.refreshData();
}

/** Moves sessions to a project (existing or new); undo gives each its own back. */
export function moveSessions(list) {
  if (!list.length) return;
  hideTooltip();
  const names = new Set(list.map((s) => s.project_name));
  const project = projectField(names.size === 1 ? [...names][0] : '');
  const error = errorLine();
  const save = async () => {
    const name = canonicalProjectName(project.input.value);
    if (!name) return showError(error, 'Choose a project.');
    modal.close();
    const moved = list.filter((s) => s.project_name !== name);
    const done = [];
    const entry = app.undos.push({
      label: `${plural(moved.length, 'session')} moved to ${name}`,
      undo: async () => {
        for (const s of done) await app.api(`/api/sessions/${s.id}`, { method: 'PUT', body: sessionBody(s) });
        app.refreshData();
      },
    }, { quiet: !moved.length });
    for (const s of moved) {
      try {
        await app.api(`/api/sessions/${s.id}`, { method: 'PUT', body: { ...sessionBody(s), project_name: name } });
        done.push(s);
      } catch (err) {
        app.toastError(`Could not move: ${err.message}`);
        break;
      }
    }
    if (!done.length) entry.cancel();
    app.clearSelection();
    app.refreshData();
  };
  const modal = openModal({
    title: `Move ${plural(list.length, 'session')} to`,
    className: 'has-picker',
    body: h('form', { class: 'auth-form', onsubmit: (e) => { e.preventDefault(); save(); } },
      field('Project', project.wrap),
      h('p', { class: 'dialog-note' }, 'Choose a project, or type a new name to create it.'),
      error,
      h('button', { type: 'submit', hidden: true })),
    footer: [
      h('button', { type: 'button', class: 'button', onclick: () => modal.close() }, 'Cancel'),
      h('button', { type: 'button', class: 'button primary', onclick: save }, 'Move'),
    ],
    onClose: () => project.picker.destroy(),
  });
  project.input.select();
  // The month's projects, to pick one (after the click that opened the dialog).
  setTimeout(() => project.picker.open(project.input.value), 0);
}

/** Renames a project everywhere, or only within one month (month view). */
export function renameProject(name, year, month) {
  hideTooltip();
  const monthOnly = Boolean(year && month);
  const project = projectField(name);
  const error = errorLine();
  const save = async () => {
    const newName = canonicalProjectName(project.input.value);
    if (!newName || newName === name) return modal.close();
    try {
      if (monthOnly) await app.api('/api/projects/rename-month', { method: 'POST', body: { year, month, old_name: name, new_name: newName } });
      else await app.api('/api/projects/rename', { method: 'POST', body: { old_name: name, new_name: newName } });
      modal.close();
      app.refreshData();
    } catch (err) {
      showError(error, `Could not rename: ${err.message}`);
    }
  };
  const modal = openModal({
    className: 'has-picker',
    title: monthOnly ? `Rename “${name}” in ${MONTH_NAMES[month - 1]} ${year}` : `Rename “${name}” everywhere`,
    body: h('form', { class: 'auth-form', onsubmit: (e) => { e.preventDefault(); save(); } },
      field('New name', project.wrap),
      h('p', { class: 'dialog-note' }, monthOnly
        ? 'Only the sessions of this month are renamed.'
        : 'Every session of this project is renamed. Choose an existing project to merge both.'),
      error,
      h('button', { type: 'submit', hidden: true })),
    footer: [
      h('button', { type: 'button', class: 'button', onclick: () => modal.close() }, 'Cancel'),
      h('button', { type: 'button', class: 'button primary', onclick: save }, 'Rename'),
    ],
    onClose: () => project.picker.destroy(),
  });
  project.input.select();
}

// ---------------------------------------------------------------------------
// The ⋯ menu
// ---------------------------------------------------------------------------

async function exportData(format) {
  try {
    const res = await app.api(`/api/export?format=${format}`, { raw: true });
    const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '');
    const url = URL.createObjectURL(await res.blob());
    const a = h('a', { href: url, download: name ? name[1] : `focus-export.${format}` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (err) {
    app.toastError(`Export failed: ${err.message}`);
  }
}

async function importFile(file) {
  const form = new FormData();
  form.append('file', file);
  toast('Importing…');
  try {
    const res = await app.api('/api/import', { method: 'POST', body: form });
    toast(`Imported ${res.imported} session${res.imported === 1 ? '' : 's'}, skipped ${res.skipped} (duplicates or invalid).`, { type: 'success' });
    app.refreshData();
  } catch (err) {
    app.toastError(`Import failed: ${err.message}`);
  }
}

/** The command lines signed in with `focus login`, each signed out here. */
async function cliLogins() {
  const list = h('div', { class: 'logins-list' });
  const day = (date) => new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const load = async () => {
    let logins = [];
    try { logins = await app.api('/api/cli-logins'); } catch { /* shown empty */ }
    list.replaceChildren(...(logins.length ? logins.map((l) => h('div', { class: 'login-row' },
      h('b', null, l.name),
      h('span', { class: 'login-when' }, l.used_at ? `used ${day(l.used_at)}` : `signed in ${day(l.created_at)}`),
      h('button', {
        type: 'button', class: 'button ghost danger-text',
        onclick: async () => {
          try {
            await app.api(`/api/cli-logins/${l.id}`, { method: 'DELETE' });
            toast(`${l.name} signed out`);
          } catch (err) {
            app.toastError(err.message);
          }
          load();
        },
      }, 'Sign out'))) : [h('p', { class: 'dialog-note' }, 'No command line is signed in.')]));
  };
  await load();
  openModal({
    title: 'Command-line logins',
    body: [
      list,
      h('p', { class: 'dialog-note' }, 'Each focus login stays signed in after a password change, until you sign it out here.'),
    ],
  });
}

export function openMoreMenu(anchor) {
  const month = app.state.activeTab === 'tab-month';
  openMenu(anchor, [
    month && (app.isSelecting()
      ? { label: 'Stop selecting', icon: 'close', hint: 'Esc', run: () => app.clearSelection() }
      : { label: 'Select sessions', icon: 'check', run: () => app.startSelecting() }),
    month && 'separator',
    { label: 'Export JSON', icon: 'download', run: () => exportData('json') },
    { label: 'Export CSV', icon: 'file', run: () => exportData('csv') },
    { label: 'Import a file…', icon: 'upload', run: () => $('import-input').click() },
    'separator',
    { label: 'Command-line logins', icon: 'terminal', run: cliLogins },
  ], { title: 'Focus' });
}

export function initDialogs(theApp) {
  app = theApp;
  $('btn-more-menu').addEventListener('click', (e) => openMoreMenu(e.currentTarget));
  $('import-input').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) await importFile(file);
  });
}
