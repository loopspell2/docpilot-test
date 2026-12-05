import { useEffect, useState } from 'react';
import { api, ApiError, FileItem, Job, Order, User } from './api';

const TOOLS = ['compress', 'merge', 'split', 'ocr', 'convert'];
const PAGE_SIZE = 10;

export default function Dashboard({ onLogout }: { onLogout: () => void }) {
  const [me, setMe] = useState<User | null>(null);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [tool, setTool] = useState(TOOLS[0]);
  const [busyFile, setBusyFile] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [order, setOrder] = useState<Order | null>(null);
  const [copyStatus, setCopyStatus] = useState('');

  async function loadMe() {
    try {
      const { user } = await api.me();
      setMe(user);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onLogout();
    }
  }

  async function loadFiles() {
    const { items } = await api.files();
    setFiles(items);
  }

  async function loadJobs(p: number) {
    const res = await api.jobs(p, PAGE_SIZE);
    setJobs(res.items);
    setTotal(res.total);
  }

  useEffect(() => {
    loadMe();
    loadFiles();
  }, []);

  useEffect(() => {
    loadJobs(page);
  }, [page]);

  async function run(fileId: string) {
    setBusyFile(fileId);
    setMessage('');
    try {
      const { credits } = await api.runTool(tool, fileId);
      if (typeof credits === 'number') {
        setMe((prev) => (prev ? { ...prev, credits } : prev));
      }
      setMessage(`Done: ${tool}`);
      await loadJobs(page);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'NO_CREDITS') setMessage('No credits left. Please buy a pack.');
      else setMessage('Something went wrong');
    } finally {
      setBusyFile(null);
    }
  }

  async function buy(pack: string) {
    const { order } = await api.createOrder(pack);
    setOrder(order);
  }

  async function copyReferral() {
    if (!me?.referralCode) return;
    try {
      await navigator.clipboard.writeText(me.referralCode);
      setCopyStatus('Copied');
    } catch {
      setCopyStatus('Copy failed');
    }
    setTimeout(() => setCopyStatus(''), 2000);
  }

  if (!me) return <div className="center muted">Loading…</div>;

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="page">
      <header>
        <strong>DocPilot</strong>
        <span className="muted">{me.name}</span>
        <button className="link" onClick={onLogout}>
          Log out
        </button>
      </header>

      <section className="card stats">
        <div>
          <div className="muted">Credits</div>
          <div className="big">{me.credits}</div>
        </div>
        <div>
          <div className="muted">Plan</div>
          <div className="big">{me.planActive ? me.plan : 'None'}</div>
          {me.planActive && me.planExpiresAt && (
            <div className="muted small">till {new Date(me.planExpiresAt).toLocaleString()}</div>
          )}
        </div>
        <div>
          <div className="muted">Referral code</div>
          <div className="row">
            <code>{me.referralCode}</code>
            <button className="link" onClick={copyReferral}>
              Copy
            </button>
          </div>
          {copyStatus && <div className="muted small">{copyStatus}</div>}
        </div>
        <div className="buy">
          <button onClick={() => buy('pack10')}>₹9 · 10 tasks</button>
          <button onClick={() => buy('weekly')}>₹29 · Weekly</button>
          <button onClick={() => buy('monthly')}>₹79 · Monthly</button>
        </div>
      </section>

      {order && (
        <section className="card notice">
          Order <code>{order.id}</code> created for ₹{order.amount}. To simulate the payment, run in the server folder:
          <pre>npm run pay -- {order.id}</pre>
          then <button className="link" onClick={loadMe}>refresh</button>.
        </section>
      )}

      <section className="card">
        <div className="row">
          <h2>My files</h2>
          <select value={tool} onChange={(e) => setTool(e.target.value)}>
            {TOOLS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        {message && <p className="notice">{message}</p>}
        <ul className="list">
          {files.map((f) => (
            <li key={f.id}>
              <span>
                {f.name} <span className="muted small">· {f.pages} pages · {f.sizeKb} KB</span>
              </span>
              <button disabled={busyFile === f.id} onClick={() => run(f.id)}>
                {busyFile === f.id ? 'Working…' : `Run ${tool}`}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2>History</h2>
        {jobs.length === 0 && <p className="muted">Nothing here yet.</p>}
        <ul className="list">
          {jobs.map((j) => (
            <li key={j.id}>
              <span>
                {j.tool} · {files.find((f) => f.id === j.fileId)?.name ?? j.fileId}
              </span>
              <span className="muted small">{new Date(j.createdAt).toLocaleString()}</span>
            </li>
          ))}
        </ul>
        <div className="row">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Prev
          </button>
          <span className="muted">
            Page {page} of {pages}
          </span>
          <button disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </div>
      </section>
    </div>
  );
}
