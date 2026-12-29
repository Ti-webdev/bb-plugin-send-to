import { test, expect, mock } from 'bun:test';
mock.module('@get-bb/plugin-sdk/app', () => ({ definePluginApp: setup => setup, ThreadChat: () => null }));
const slots = { experimental_tab() {} };
mock.module('sonner', () => ({ toast: { error: mock() } }));
const { default: setup } = await import('./app.tsx');
const { toast } = await import('sonner');

test('menu and keyboard route the draft once and preserve edits during send', async () => {
  const commands = [], menu = [];
  setup({ slots, composer: { experimental_registerCommand: cmd => commands.push(cmd), customize: opts => menu.push(...opts.sendMenu) } });
  const composer = { key: 'a', scope: { kind: 'thread', threadId: 'a', projectId: 'p', environmentId: 'env' },
    replace(fn) { this.draft = fn(this.draft); } };
  const threads = { get: async () => ({ providerId: 'acp-omp', status: 'idle' }),
    spawn: mock(() => ({ id: 'thr_101' })), fork: mock(() => ({ id: 'thr_202' })) };
  const navigate = { toThread: mock() };
  const plugins = { callRpc: mock(async () => ({ threadId: 'thr_side' })) };
  const panel = { openTab: mock(() => true) };
  threads.send = mock(async () => ({ ok: true }));
  const ctx = { composer, sdk: { threads, plugins }, navigate, panel };
  for (const item of [...menu, ...commands]) {
    const file = { type: 'localFile', path: 'note.txt', name: 'note.txt' };
    composer.draft = { text: 'hello', mentions: [], attachments: [file] };
    const sending = item.run(ctx);
    await item.run(ctx);
    await sending;
    if (item.id === 'side') {
      expect(panel.openTab.mock.lastCall[0].params.threadId).toBe('thr_side');
      expect(threads.send.mock.lastCall[0]).toMatchObject({ threadId: 'thr_side', input: [{ type: 'text', text: 'hello', mentions: [] }, file] });
    } else {
      const fork = item.id === 'fork';
      expect(navigate.toThread).toHaveBeenLastCalledWith(fork ? 'thr_202' : 'thr_101');
      expect((fork ? threads.fork : threads.spawn).mock.lastCall[0].input[1]).toEqual(file);
    }
    expect(composer.draft).toEqual({ text: '', mentions: [], attachments: [] });
  }
  expect(plugins.callRpc).toHaveBeenCalledTimes(1);
  expect(threads.send).toHaveBeenCalledTimes(1);
  expect(navigate.toThread).toHaveBeenCalledTimes(4);
  panel.openTab.mockReturnValue(false);
  composer.draft.text = 'keep';
  await menu.find(item => item.id === 'side').run(ctx);
  expect(threads.send).toHaveBeenCalledTimes(1);
  expect(composer.draft.text).toBe('keep');
  expect(threads.spawn).toHaveBeenCalledTimes(2);
  expect(threads.fork).toHaveBeenCalledTimes(2);
  expect(threads.fork.mock.calls[0][0].sourceThreadId).toBe('a');
  expect(threads.fork.mock.calls[0][0].input[0].text).toBe('hello');
  const { text, mentions } = threads.spawn.mock.calls[0][0].input[0];
  expect(text).toBe('hello\n\n@thread:a');
  expect(text.slice(mentions[0].start, mentions[0].end)).toBe('@thread:a');
  expect(mentions[0].resource).toMatchObject({ kind: 'thread', threadId: 'a', projectId: 'p' });
  composer.draft.text = 'first';
  const sending = menu[0].run(ctx);
  composer.draft = { ...composer.draft, text: 'next' };
  await sending;
  expect(composer.draft.text).toBe('next');
});

test('busy OMP forks through the previous reply and keeps the draft if none exists', async () => {
  let fork;
  setup({ slots, composer: { experimental_registerCommand() {}, customize: opts => { fork = opts.sendMenu.find(m => m.id === 'fork'); } } });
  const scope = { kind: 'turn', turnId: 'old' };
  const events = [
    { seq: 2, type: 'turn/completed', scope: { kind: 'turn', turnId: 'first' } },
    { seq: 8, type: 'item/completed', scope, data: { item: { type: 'agentMessage', text: 'Earlier' } } },
    { seq: 9, type: 'item/completed', scope, data: { item: { type: 'agentMessage', text: 'Done' } } },
    ...Array.from({ length: 20 }, (_, i) => ({ seq: 10 + i, type: 'item/completed', scope,
      data: { item: { type: 'agentMessage', parentToolCallId: 'child', text: 'Nested' } } })),
    { seq: 30, type: 'turn/completed', scope },
    { seq: 32, type: 'item/completed', scope: { ...scope, turnId: 'live' }, data: { item: { type: 'agentMessage', text: 'Working' } } },
  ];
  const threads = { get: async () => ({ providerId: 'acp-omp', status: 'active' }),
    events: { list: async ({ types, beforeSeq = Infinity, order, limit = 100 }) => {
      const rows = events.filter(e => types.includes(e.type) && e.seq < beforeSeq);
      return (order === 'desc' ? rows.reverse() : rows).slice(0, limit);
    } },
    fork: mock(() => ({ id: 'new' })) };
  const composer = { key: 'busy', scope: { kind: 'thread', threadId: 'source' },
    draft: { text: 'branch', mentions: [], attachments: [] }, replace(fn) { this.draft = fn(this.draft); } };
  const ctx = { composer, sdk: { threads }, navigate: { toThread: mock() } };
  await fork.run(ctx);
  expect(threads.fork.mock.lastCall[0]).toMatchObject({ sourceSeqEnd: 9, input: [{ text: 'branch', type: 'text', mentions: [] }] });
  events.splice(0, events.length - 1);
  composer.draft.text = 'keep';
  await fork.run(ctx);
  expect(threads.fork).toHaveBeenCalledTimes(1);
  expect(composer.draft.text).toBe('keep');
  expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('No completed reply'));
  expect(ctx.navigate.toThread).toHaveBeenCalledTimes(1);
});
