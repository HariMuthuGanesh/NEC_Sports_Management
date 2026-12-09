import { useEffect, useState } from 'react';
import { apiFetch } from '../../services/api/apiServices';
import Button from './Button';
import { useAuth } from '../../context/AuthContext';
import './EventEnrollment.css';

export const isInterCollege = (item) =>
  (item?.tournament_scope || item?.scope) === 'Inter-Collegiate';

export function HostSchedule({ url }) {
  return url
    ? <a href={url} target="_blank" rel="noreferrer">View host schedule</a>
    : <span>Awaiting host schedule</span>;
}

export function StudentEventEnrollment({ event, onSignIn }) {
  const { currentUser, ROLES } = useAuth();
  const canApply = ['Player', 'Captain'].includes(currentUser?.role);
  const path = `/events/${event.event_id}/applications`;
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!canApply) return;
    let active = true;
    setBusy(true);
    apiFetch(`${path}/me`).then((application) => {
      if (active) setStatus(application?.status);
    }).catch((err) => {
      if (active) setError(err.message);
    }).finally(() => {
      if (active) setBusy(false);
    });
    return () => { active = false; };
  }, [canApply, path]);

  async function apply() {
    setBusy(true);
    setError('');
    try {
      const application = await apiFetch(path, 'POST');
      setStatus(application.status);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {status ? <span role="status">Application {status.toLowerCase()}</span>
        : event.applications_open ? (
          canApply ? <Button onClick={apply} disabled={busy || Boolean(error)}>Apply</Button>
            : (!currentUser || currentUser.role === ROLES.PUBLIC)
              ? <Button onClick={onSignIn}>Sign in to apply</Button>
              : <span>Enrollment open for students</span>
        ) : <span>Enrollment closed</span>}
      {error && <div role="alert">{error}</div>}
    </div>
  );
}

export function ManageEventEnrollment({ event, onSaved }) {
  const inter = isInterCollege(event);
  const path = `/events/${event.event_id}`;
  const [enabled, setEnabled] = useState(Boolean(event.student_applications_enabled));
  const [schedule, setSchedule] = useState(event.host_schedule_url || '');
  const [applications, setApplications] = useState([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    apiFetch(`${path}/applications`).then((data) => {
      if (active) setApplications(data);
    }).catch((err) => {
      if (active) setError(err.message);
    }).finally(() => {
      if (active) setBusy(false);
    });
    return () => { active = false; };
  }, [path]);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch(`${path}/workflow`, 'PUT', {
        applicationsEnabled: enabled, hostScheduleUrl: inter ? schedule : ''
      });
      setNotice('Event settings saved.');
      onSaved?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="nec-event-enrollment">
      <form onSubmit={save}>
        <label><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Enable student applications when IMS is connected</label>
        <p>Online applications and leadership approvals are inactive until IMS is connected.</p>
        {inter && (
          <label>
            Host schedule link
            <input type="url" value={schedule} maxLength={2048} onChange={(e) => setSchedule(e.target.value)} />
          </label>
        )}
        <Button type="submit" disabled={busy}>Save settings</Button>
      </form>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      <EventReviewSchedule path={path} />
      <EventInvitation path={path} />
      <h3>{inter ? 'NEC squad applications' : 'Student applications'}</h3>
      {applications.length ? (
        <ul>{applications.map((application) => (
          <li key={application.student_id}>
            <span>{application.student_name} ({application.register_number})</span>
            <span>{application.status}</span>
          </li>
        ))}</ul>
      ) : !busy && <p>No applications yet.</p>}
    </section>
  );
}

const deadlineFields = [
  ['department', 'Department coordinator shortlist'],
  ['leadership', 'President or Vice President review'],
  ['finalApproval', 'Sports President final approval']
];

function EventReviewSchedule({ path }) {
  const [schedule, setSchedule] = useState(null);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch(`${path}/review-schedule`).then((data) => {
      if (active) setSchedule(data);
    }).catch((error) => {
      if (active) setMessage(error.message);
    });
    return () => { active = false; };
  }, [path]);

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    try {
      const deadlines = Object.fromEntries(deadlineFields.map(([field]) => [field, schedule[field] || '']));
      await apiFetch(`${path}/review-schedule`, 'PUT', deadlines);
      setMessage('Review deadlines saved.');
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save}>
      <h3>Review deadlines (IST)</h3>
      {schedule && <>
        <p>Registration closes {schedule.registration ? schedule.registration.replace('T', ' ') : 'when a deadline is set'}.</p>
        {deadlineFields.map(([field, label]) => (
          <label key={field}>
            {label}
            <input type="datetime-local" value={schedule[field] || ''}
              onChange={(event) => setSchedule((current) => ({ ...current, [field]: event.target.value }))} />
          </label>
        ))}
        <Button type="submit" disabled={saving}>Save review deadlines</Button>
      </>}
      {message && <p role="status">{message}</p>}
    </form>
  );
}

function EventInvitation({ path }) {
  const [instructions, setInstructions] = useState('');
  const [recipientCount, setRecipientCount] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function send(preview) {
    setBusy(true);
    setMessage('');
    if (preview) setRecipientCount(null);
    try {
      const result = await apiFetch(`${path}/invitations`, 'POST', { preview, instructions });
      if (preview) setRecipientCount(result.recipientCount);
      else if (result.reason === 'EMAIL_NOT_CONFIGURED') setMessage('Configure SMTP to send event invitations.');
      else if (!result.success) setMessage(`Delivery encountered errors. Sent to ${result.sentCount} students.`);
      else {
        setMessage(`Invitation sent to ${result.sentCount} students.`);
        setRecipientCount(null);
      }
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => { event.preventDefault(); send(false); }}>
      <h3>Email event invitation</h3>
      <label>
        Registration instructions
        <textarea required maxLength={2000} value={instructions} onChange={(event) => setInstructions(event.target.value)} />
      </label>
      <p>The email includes the event, tournament, and deadline. Provide a registration method students can use today.</p>
      <Button type="button" onClick={() => send(true)} disabled={busy}>Preview interested students</Button>
      {recipientCount !== null && <span role="status"> {recipientCount} recipients</span>}
      <Button type="submit" disabled={busy || !recipientCount || !instructions.trim()}>Send invitation</Button>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
