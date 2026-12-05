import { useCallback, useState } from 'react';
import { ingestImage, ingestPdf, ingestText } from './ingest';
import type { T } from './i18n';
import type { LlmProvider } from './lib/llm';
import type { useDocs } from './store';

/** Shared file ingestion handler used by both Onboarding and Materials. */
export function useFileIngest(docsApi: ReturnType<typeof useDocs>, llm: LlmProvider | null, t: T) {
  const [msgs, setMsgs] = useState<string[]>([]);
  const [working, setWorking] = useState<string[]>([]);

  const handleFiles = useCallback(
    async (files: FileList | File[]) => {
      const out: string[] = [];
      for (const f of Array.from(files)) {
        setWorking((w) => [...w, f.name]);
        try {
          if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
            const bytes = await f.arrayBuffer();
            const d = await ingestPdf(f.name, bytes);
            if (!d.pages.some((p) => p.text.trim().length > 40)) out.push(`${f.name}: ${t.lib_no_text}`);
            else await docsApi.add(d, bytes);
          } else if (f.type.startsWith('image/')) {
            if (!llm) out.push(`${f.name}: ${t.lib_image_needs_key}`);
            else await docsApi.add(await ingestImage(f.name, f, llm));
          } else {
            await docsApi.add(ingestText(f.name, await f.text()));
          }
        } catch (e) {
          out.push(`${f.name}: ${t.lib_failed} (${(e as Error).message})`);
        } finally {
          setWorking((w) => w.filter((x) => x !== f.name));
        }
      }
      setMsgs(out);
    },
    [docsApi, llm, t],
  );

  return { handleFiles, msgs, working, clearMsgs: () => setMsgs([]) };
}
