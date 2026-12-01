import { useState, type FormEvent, type ReactElement } from 'react';
import { errorMessage, getIdentity } from './api/campushubApi';
import { Workspace } from './components/Workspace';
import styles from './App.module.css';

interface Identity {
  userId: string;
  token: string;
}

export function App(): ReactElement {
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [busyCount, setBusyCount] = useState(0);
  function busy(value: boolean): void {
    setBusyCount((count: number): number =>
      Math.max(0, count + (value ? 1 : -1)),
    );
  }
  async function signIn(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (verifying || busyCount > 0) return;
    const token = draft.trim();
    if (!token) return;
    setVerifying(true);
    setError('');
    try {
      const userId = await getIdentity(token);
      setIdentity({ userId, token });
      setDraft('');
    } catch (failure: unknown) {
      setError(errorMessage(failure));
    } finally {
      setVerifying(false);
    }
  }
  function signOut(): void {
    if (verifying || busyCount > 0) return;
    setIdentity(null);
    setDraft('');
    setError('');
  }
  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <a className={styles.brand} href="#">
          <span className={styles.brandMark} aria-hidden="true">
            C
          </span>
          CampusHub
          <span className={styles.brandSuffix}> / campus life, connected</span>
        </a>
        <a
          className={styles.navLink}
          href={identity ? '#my-bookings' : '#campus-pass'}
        >
          My Bookings ↗
        </a>
      </header>
      <main>
        <section className={styles.hero}>
          <div>
            <p className={styles.eyebrow}>MORE SPACE FOR WHAT’S NEXT</p>
            <h1>
              Your campus.
              <br />
              <em>Your possibilities.</em>
            </h1>
            <p>
              Find a quiet corner, bring an idea to life, or make room for
              collaboration. Your next great session starts here.
            </p>
          </div>
          <aside id="campus-pass" className={styles.student}>
            <p className={styles.eyebrow}>YOUR CAMPUS PASS</p>
            <h2>Welcome, student.</h2>
            {identity ? (
              <>
                <p className={styles.note}>
                  Current student: <strong>{identity.userId}</strong>
                </p>
                <button
                  type="button"
                  disabled={busyCount > 0 || verifying}
                  onClick={signOut}
                >
                  Sign out
                </button>
              </>
            ) : (
              <>
                <form
                  onSubmit={(event): void => {
                    void signIn(event);
                  }}
                >
                  <label htmlFor="access-token">Access token</label>
                  <div className={styles.studentControls}>
                    <input
                      id="access-token"
                      type="password"
                      autoComplete="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      required
                      value={draft}
                      disabled={verifying}
                      onChange={(event): void => setDraft(event.target.value)}
                    />
                    <button type="submit" disabled={verifying}>
                      {verifying ? 'Checking…' : 'Sign in'}
                    </button>
                  </div>
                </form>
                {error && (
                  <p role="alert" className={styles.error}>
                    {error}
                  </p>
                )}
                <p className={styles.note}>
                  Enter your issued access token to manage reservations. Sign in
                  again after reloading the page.
                </p>
              </>
            )}
          </aside>
        </section>
        {identity && (
          <Workspace
            key={identity.token}
            userId={identity.userId}
            token={identity.token}
            onBusyChange={busy}
          />
        )}
      </main>
      <footer className={styles.footer}>
        <span>CampusHub</span>
        <span>Find your focus. Make your mark.</span>
        <span>CS 5500</span>
      </footer>
    </div>
  );
}
