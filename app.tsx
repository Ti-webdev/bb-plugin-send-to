import { definePluginApp, ThreadChat, type ExperimentalComposerActionContext, type PluginComposerApi } from '@get-bb/plugin-sdk/app';
import { z } from 'zod';
import { toast } from 'sonner';

const pending = new Set<string>();
function disabled(c: PluginComposerApi) {
  return c.isEmpty || c.isSubmitting || c.isSubmittingBlocked || pending.has(c.key);
}

async function forkPoint({ threads }: ExperimentalComposerActionContext['sdk'], threadId: string) {
  const { providerId, status } = await threads.get({ threadId });
  if (providerId !== 'acp-omp' || status === 'idle' || status === 'error') return {};

  // A completed message in the running turn is not a forkable checkpoint.
  const [end] = await threads.events.list({ threadId, types: ['turn/completed'], order: 'desc', limit: 1 });
  if (end?.scope.kind === 'turn') {
    const turnId = end.scope.turnId;
    let beforeSeq = end.seq;
    for (;;) {
      const page = await threads.events.list({ threadId, beforeSeq, order: 'desc',
        types: ['item/completed', 'turn/started'], limit: 20 });
      for (const event of page) {
        if (event.scope.kind !== 'turn' || event.scope.turnId !== turnId) continue;
        if (event.type === 'turn/started') break;
        if (event.type === 'item/completed' && event.data.item.type === 'agentMessage' &&
            !event.data.item.parentToolCallId && event.data.item.text.trim()) return { sourceSeqEnd: event.seq };
      }
      if (page.length < 20 || page.some(e => e.type === 'turn/started' && e.scope.kind === 'turn' && e.scope.turnId === turnId)) break;
      beforeSeq = page[page.length - 1]!.seq;
    }
  }
  throw new Error('No completed reply to fork. Wait for a reply or choose “Send to new thread”.');
}

const sideTab = { id: 'side-chat', context: { kind: 'thread' }, availability: 'action' } as const;
const sideChat = z.object({ threadId: z.string().min(1) });

async function send({ composer: c, sdk, navigate, panel }: ExperimentalComposerActionContext, destination: 'new' | 'fork' | 'side') {
  const { scope, key, draft, selection } = c;
  if (scope.kind !== 'thread' || disabled(c)) return;
  const { threadId, projectId, environmentId } = scope;
  const mentions = draft.mentions.map(({ from: start, to: end, ...resource }) => ({
    start, end, resource: resource.kind === 'plugin' ? { ...resource, itemId: resource.id } : resource,
  }));
  let text = draft.text;
  if (destination === 'new' && !mentions.some(({ resource }) => resource.kind === 'thread' && resource.threadId === threadId)) {
    const link = `@thread:${threadId}`;
    text += text ? '\n\n' : '';
    mentions.push({ start: text.length, end: text.length + link.length,
      resource: { kind: 'thread', threadId, projectId, label: 'Source thread' } });
    text += link;
  }
  const input = text ? [{ type: 'text' as const, text, mentions }, ...draft.attachments] : [...draft.attachments];
  pending.add(key);
  try {
    let targetId: string | undefined;
    if (destination === 'side') {
      const source: Record<string, string | number> = { sourceThreadId: threadId, anchorText: '' };
      const { sourceSeqEnd } = await forkPoint(sdk, threadId);
      if (sourceSeqEnd !== undefined) source.sourceSeqEnd = sourceSeqEnd;
      const chat = await sdk.plugins.callRpc({ pluginId: 'side-chat', method: 'createSideChat',
        input: source, outputSchema: sideChat });
      if (!panel.openTab({ tab: sideTab, title: 'Side chat', params: chat })) {
        throw new Error('Could not open the side chat. Your draft was not sent.');
      }
      await sdk.threads.send({ threadId: chat.threadId, input, mode: 'queue-if-active' });
    } else {
      const thread = destination === 'fork'
        ? await sdk.threads.fork({ sourceThreadId: threadId, input, ...await forkPoint(sdk, threadId) })
        : await sdk.threads.spawn({ ...selection, projectId, input,
            environment: environmentId ? { type: 'reuse', environmentId } : { type: 'project-default' } });
      targetId = thread.id;
    }
    c.replace(current => JSON.stringify(current) === JSON.stringify(draft)
      ? { text: '', mentions: [], attachments: [] } : current);
    if (targetId) navigate.toThread(targetId);
  } catch (error) {
    toast.error(error instanceof Error ? error.message : String(error));
  } finally {
    pending.delete(key);
  }
}

export default definePluginApp(app => {
  const scopes = ['thread'] as const;
  // BB only lets a plugin open its own tabs. The built-in plugin owns the hidden fork.
  app.slots.experimental_tab({ ...sideTab, title: 'Side chat', icon: 'SideChat', layout: 'flush',
    component: ({ params }) => {
      const chat = sideChat.safeParse(params);
      if (!chat.success) return <div role="alert">Missing side chat reference.</div>;
      return <ThreadChat threadId={chat.data.threadId} variant="compact" layout="contained" permissionPolicy="editable" className="h-full" />;
    } });
  const sendMenu = ([
    { id: 'new', label: 'Send to new thread' },
    { id: 'fork', label: 'Send to fork' },
    { id: 'side', label: 'Send to new side chat', icon: 'SideChat' },
  ] as const).map(item => {
    const { id, label } = item;
    const run = (ctx: ExperimentalComposerActionContext) => send(ctx, id);
    if (id !== 'side') app.composer.experimental_registerCommand({ id, title: label, scopes, run,
      defaultShortcut: { key: 'Enter', mod: true, alt: true, shift: id === 'fork' },
      isAvailable: ({ composer }) => !disabled(composer) });
    return { ...item, disabled, run };
  });
  app.composer.customize({ id: 'send-to', scopes, sendMenu });
});
