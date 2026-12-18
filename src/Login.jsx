import React, { useState, useEffect } from 'react'
import {
  ArrowRight,
  Eye,
  EyeOff,
  Mail,
  LockKeyhole,
  ShieldCheck,
  Trash2,
  UserPlus,
  CircleHelp,
  Ticket,
} from 'lucide-react'
import { api, Modal, Brand, ErrorLine, CopyButton } from './common'
export function Login({ reload }) {
  const [join, setJoin] = useState(false),
    [show, setShow] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [help, setHelp] = useState(false)
  async function submit(ev) {
    ev.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api('login', 'POST', { ...Object.fromEntries(new FormData(ev.target)), activate: join })
      await reload()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="login">
      <section className="art">
        <Brand />
        <div className="tagline">
          <h1>
            Every shot.
            <br />
            <span>Every end.</span>
          </h1>
          <p>
            Video review and game analysis
            <br />
            for your curling club.
          </p>
        </div>
      </section>
      <section className="entry">
        <button className="quiet help" onClick={() => setHelp(true)}>
          <CircleHelp />
          Need help?
        </button>
        <form className="signin" onSubmit={submit}>
          <h2>{join ? 'Activate account' : 'Welcome back'}</h2>
          <p>
            {join
              ? 'Use the invitation from your club administrator.'
              : 'Sign in to your club workspace.'}
          </p>
          <label>
            Email address
            <div className="inputIcon">
              <Mail />
              <input
                name="email"
                autoComplete="email"
                type="email"
                placeholder="you@example.com"
                required
              />
            </div>
          </label>
          {join && (
            <label>
              Invitation code
              <div className="inputIcon">
                <Ticket />
                <input name="code" placeholder="Enter your private code" required />
              </div>
            </label>
          )}
          <label>
            {join ? 'Create password' : 'Password'}
            <div className="inputIcon">
              <LockKeyhole />
              <input
                name="password"
                type={show ? 'text' : 'password'}
                placeholder={join ? 'At least 12 characters' : 'Enter your password'}
                autoComplete={join ? 'new-password' : 'current-password'}
                minLength={join ? 12 : 1}
                required
              />
              <button
                type="button"
                className="icon"
                aria-label={show ? 'Hide password' : 'Show password'}
                onClick={() => setShow(!show)}
              >
                {show ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </label>
          <ErrorLine error={error} />
          <button className="primary full" disabled={busy}>
            {busy ? 'Please wait…' : join ? 'Activate account' : 'Sign in'}
            <ArrowRight />
          </button>
          <div className="join">
            {join ? 'Already a member?' : 'Have an invitation?'}{' '}
            <button
              className="link"
              type="button"
              onClick={() => {
                setJoin(!join)
                setError('')
                setShow(false)
              }}
            >
              {join ? 'Sign in' : 'Activate account'}
            </button>
          </div>
        </form>
        <div className="privacy">
          <ShieldCheck />
          Private access for club members only
        </div>
      </section>
      {help && (
        <Modal title="Member access" close={() => setHelp(false)}>
          <p>
            Ask your club administrator for an invitation. Use the email address they invited and the
            single-use code within 48 hours.
          </p>
          <h3>Forgot your password?</h3>
          <p>
            Contact your club administrator for a replacement invitation. This signs out your other
            sessions.
          </p>
        </Modal>
      )}
    </main>
  )
}
export function Members({ close, user }) {
  const [members, set] = useState([]),
    [code, setCode] = useState(''),
    [error, fail] = useState('')
  const run = async (method, email) => {
    try {
      fail('')
      if (method) {
        const r = await api('members', method, { email })
        setCode(r.code || '')
      }
      set(await api('members'))
    } catch (e) {
      fail(e.message)
    }
  }
  useEffect(() => {
    run()
  }, [])
  return (
    <Modal title="Club members" close={close}>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          run('POST', e.target.email.value)
        }}
      >
        <input
          name="email"
          type="email"
          aria-label="Member email"
          placeholder="Member email address"
          required
        />
        <button className="primary">
          <UserPlus /> Invite
        </button>
      </form>
      <ErrorLine error={error} />
      {code && (
        <div className="notice">
          Send this code privately to the invited address. It expires in 48 hours.
          <p>
            <code>{code}</code>
          </p>
          <CopyButton value={code}>Copy code</CopyButton>
        </div>
      )}
      {members.map((m) => (
        <div className="spread person" key={m.email}>
          <div>
            {m.email}
            <small>{m.expires ? 'Invited' : m.admin ? 'Admin' : 'Member'}</small>
          </div>
          {m.email !== user.email && (
            <button
              className="danger"
              onClick={() =>
                confirm('Revoke ' + m.email + ' and sign out all their sessions?') &&
                run('DELETE', m.email)
              }
            >
              <Trash2 />
              Revoke
            </button>
          )}
        </div>
      ))}
    </Modal>
  )
}
