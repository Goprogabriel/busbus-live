import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { statusLabel, type Status } from '../api';

export function StatusBadge({ status }: { status: Status }) {
  const tone = {
    new: ' badge-info', review: ' badge-warm', waitlisted: ' badge-muted', accepted: ' badge-good',
    rejected: ' badge-danger', withdrawn: ' badge-muted', archived: ' badge-muted',
  }[status];
  return <span className={'badge' + tone}>{statusLabel[status]}</span>;
}

export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <div className={'notice' + (error ? ' error' : '')} role={error ? 'alert' : 'status'}>{error && <AlertCircle size={17} aria-hidden />}{children}</div>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><strong>{title}</strong>{children && <div>{children}</div>}</div>;
}

export function Dialog({ title, close, children, className }: { title: string; close: () => void; children: ReactNode; className?: string }) {
  const panel = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = panel.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={panel} className={className} onCancel={event => { event.preventDefault(); close(); }} aria-label={title}>
    <header className="dialog-heading"><h2>{title}</h2><button className="icon-btn" type="button" aria-label="Luk" onClick={close}><X size={20} /></button></header>
    {children}
  </dialog>;
}

export function useQuery<T>(fetcher: () => Promise<T>, dependencies: readonly unknown[]) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const [loading, pending] = useState(true);
  useEffect(() => {
    let current = true;
    pending(true);
    setError('');
    fetcher().then(value => {
      if (current) { setData(value); pending(false); }
    }).catch(failure => {
      if (current) { setError(failure instanceof Error ? failure.message : String(failure)); pending(false); }
    });
    return () => { current = false; };
  }, dependencies);
  return { data, error, loading };
}

export function useAction(onSuccess?: () => void) {
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function run<T>(task: () => Promise<T>, success = ''): Promise<T | undefined> {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await task();
      setMessage(success);
      onSuccess?.();
      return result;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  function feedback() {
    return error ? <Notice error>{error}</Notice> : message ? <Notice>{message}</Notice> : null;
  }
  return { busy, run, feedback };
}
