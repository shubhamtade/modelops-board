import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Loader2, KeyRound } from 'lucide-react'
import { createModel } from '../api/models'
import { createApiKey } from '../api/admin'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/Toasts'
import CodeSnippet from '../components/CodeSnippet'
import { errMsg, slugify } from '../lib/format'

const FRAMEWORKS = ['PyTorch', 'sklearn', 'YOLO', 'LLM', 'ONNX', 'TensorFlow', 'Other']
const EMPTY = { name: '', slug: '', description: '', owner: '', team: '', framework: 'PyTorch', task: '', environment: 'prod', endpoint_url: '', health_url: '', metrics_url: '', latency_target_ms: 500, tags: '' }

function Field({ label, children, className = '' }) {
  return <div className={className}><label className="label">{label}</label>{children}</div>
}

export default function NewModel() {
  const { isAdmin, canEdit } = useAuth()
  const toast = useToast()
  const [f, setF] = useState(EMPTY)
  const [slugTouched, setSlugTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState(null)
  const [key, setKey] = useState(null)
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }))

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const body = { ...f, slug: f.slug || slugify(f.name), latency_target_ms: Number(f.latency_target_ms) || 500, tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean) }
      Object.keys(body).forEach((k) => body[k] === '' && delete body[k])
      setCreated(await createModel(body))
      toast.success('Model registered')
    } catch (ex) { toast.error(errMsg(ex)) } finally { setBusy(false) }
  }

  const makeKey = async () => {
    try { setKey((await createApiKey(`${created.slug}-key`)).key) } catch (ex) { toast.error(errMsg(ex)) }
  }

  if (!canEdit) return <div className="py-16 text-center text-slate-500">You need the editor role to register models.</div>

  if (created) {
    const slug = created.slug
    const apiKey = key || 'mo_live_xxx'
    const sdk = `from fastapi import FastAPI
from modelops import ModelOps

app = FastAPI()
mo = ModelOps(board_url="http://localhost:8000", api_key="${apiKey}",
              model="${slug}", version="v1")
mo.instrument_fastapi(app, include=["/predict"])`
    const docker = `services:
  ${slug}:
    image: your-image:v1
    labels:
      modelops.model: "${slug}"
      modelops.version: "v1"
      modelops.health: "http://${slug}:8000/health"
      modelops.metrics: "http://${slug}:8000/metrics"`
    const curl = `curl -X POST http://localhost:8000/api/v1/deployments \\
  -H "Authorization: Bearer ${apiKey}" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"${slug}","version":"v2","environment":"${created.environment || 'prod'}","notes":"deployed from CI"}'`
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="card flex items-center gap-3 border-emerald-500/30 bg-emerald-500/5 p-5">
          <CheckCircle2 className="text-emerald-500" size={26} />
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-white">{created.name} registered</h1>
            <p className="text-sm text-slate-500">Connect it to the board using one of the options below.</p>
          </div>
          <Link to={`/models/${slug}`} className="btn btn-primary ml-auto">Open model page</Link>
        </div>
        {isAdmin && (
          <div className="flex items-center gap-3 text-sm">
            <button className="btn" onClick={makeKey} disabled={!!key}><KeyRound size={14} />{key ? 'Key created and inserted below' : 'Create an API key for this model'}</button>
            {key && <span className="text-xs text-amber-500">Copy it now — it is shown only once.</span>}
          </div>
        )}
        <CodeSnippet title="Option A · Python SDK (FastAPI)" language="python" code={sdk} />
        <CodeSnippet title="Option C · Docker labels" language="yaml" code={docker} />
        <CodeSnippet title="Deploy event from CI" language="bash" code={curl} />
        <div className="flex gap-2"><button className="btn" onClick={() => { setCreated(null); setF(EMPTY); setKey(null); setSlugTouched(false) }}>Register another</button></div>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-3xl space-y-5">
      <div><h1 className="page-title">Register model</h1><p className="text-sm text-slate-500">Add a model to the registry. You can connect telemetry afterwards.</p></div>
      <div className="card grid gap-4 p-5 sm:grid-cols-2">
        <Field label="Name *"><input className="input" required value={f.name} onChange={(e) => { set('name', e.target.value); if (!slugTouched) set('slug', slugify(e.target.value)) }} placeholder="Sentiment API" /></Field>
        <Field label="Slug"><input className="input font-mono" value={f.slug} onChange={(e) => { setSlugTouched(true); set('slug', e.target.value) }} placeholder="sentiment-api" /></Field>
        <Field label="Description" className="sm:col-span-2"><input className="input" value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
        <Field label="Owner"><input className="input" value={f.owner} onChange={(e) => set('owner', e.target.value)} /></Field>
        <Field label="Team"><input className="input" value={f.team} onChange={(e) => set('team', e.target.value)} /></Field>
        <Field label="Framework"><select className="input" value={f.framework} onChange={(e) => set('framework', e.target.value)}>{FRAMEWORKS.map((x) => <option key={x}>{x}</option>)}</select></Field>
        <Field label="Task"><input className="input" value={f.task} onChange={(e) => set('task', e.target.value)} placeholder="text-classification" /></Field>
        <Field label="Environment"><select className="input" value={f.environment} onChange={(e) => set('environment', e.target.value)}><option>prod</option><option>staging</option><option>dev</option></select></Field>
        <Field label="Latency target (ms)"><input className="input" type="number" min="1" value={f.latency_target_ms} onChange={(e) => set('latency_target_ms', e.target.value)} /></Field>
        <Field label="Endpoint URL" className="sm:col-span-2"><input className="input" type="url" value={f.endpoint_url} onChange={(e) => set('endpoint_url', e.target.value)} placeholder="http://localhost:9001/predict" /></Field>
        <Field label="Health URL"><input className="input" type="url" value={f.health_url} onChange={(e) => set('health_url', e.target.value)} placeholder="http://localhost:9001/health" /></Field>
        <Field label="Metrics URL (Prometheus)"><input className="input" type="url" value={f.metrics_url} onChange={(e) => set('metrics_url', e.target.value)} placeholder="http://localhost:9001/metrics" /></Field>
        <Field label="Tags (comma separated)" className="sm:col-span-2"><input className="input" value={f.tags} onChange={(e) => set('tags', e.target.value)} placeholder="nlp, customer-facing" /></Field>
      </div>
      <div className="flex justify-end gap-2">
        <Link to="/" className="btn">Cancel</Link>
        <button className="btn btn-primary" disabled={busy}>{busy && <Loader2 size={14} className="animate-spin" />}Register model</button>
      </div>
    </form>
  )
}
