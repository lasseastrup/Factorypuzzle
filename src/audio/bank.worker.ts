import { build } from './bank.ts';
onmessage = (e: MessageEvent) => {
  const id = e.data as string;
  try {
    const t = build(id);
    (postMessage as any)(
      { id, t },
      t.ch.map((c) => c.buffer),
    );
  } catch (err) {
    postMessage({ id, err: String(err) });
  }
};
