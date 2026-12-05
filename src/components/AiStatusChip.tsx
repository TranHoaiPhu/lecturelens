import { Cpu, Loader2, Search } from 'lucide-react';
import { useApp } from '../ctx';
import { StatChip } from './ui';

export function AiStatusChip({ className = '' }: { className?: string }) {
  const { t, settings, embedState } = useApp();

  if (settings.semanticSearch && embedState.status === 'loading') {
    return (
      <StatChip
        tone="accent"
        className={className}
        title={t.sem_tooltip}
        data-ai-status="loading"
        icon={<Loader2 size={13} strokeWidth={2} className="spin" />}
        label={t.sem_status_loading(embedState.progress)}
      />
    );
  }

  if (settings.semanticSearch && embedState.status === 'ready') {
    return (
      <StatChip
        tone="green"
        className={className}
        title={t.sem_tooltip}
        data-ai-status="ready"
        icon={<Cpu size={13} strokeWidth={1.75} />}
        label={t.sem_status_ready}
      />
    );
  }

  return (
    <StatChip
      tone="neutral"
      className={className}
      title={t.sem_tooltip}
      data-ai-status={settings.semanticSearch ? embedState.status : 'disabled'}
      icon={<Search size={13} strokeWidth={1.75} />}
      label={t.sem_status_keyword}
    />
  );
}
