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

  async function review(application, status) {
    setBusy(true);
    setError('');
    try {
      await apiFetch(`${path}/applications/${application.student_id}`, 'PATCH', { status });
      setApplications((rows) => rows.map((row) =>
        row.student_id === application.student_id ? { ...row, status } : row
      ));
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
        <label><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Accept student applications</label>
        <p>Event registration must be open for students to apply.</p>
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
      <h3>{inter ? 'NEC squad applications' : 'Student applications'}</h3>
      {applications.length ? (
        <ul>{applications.map((application) => (
          <li key={application.student_id}>
            <span>{application.student_name} ({application.register_number})</span>
            <span>{application.status}</span>
            {application.status === 'Pending' && (
              <>
                <Button disabled={busy} onClick={() => review(application, 'Confirmed')}>Confirm</Button>
                <Button disabled={busy} onClick={() => review(application, 'Declined')}>Decline</Button>
              </>
            )}
          </li>
        ))}</ul>
      ) : !busy && <p>No applications yet.</p>}
    </section>
  );
}
